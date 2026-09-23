// Sync contract shared by the mobile app and the browser extension.
//
// This file is copied byte-for-byte to extension/src/background/sync/contract.ts
// (test/sync-contract-parity.ts fails if the copies drift). Keep it pure: no
// imports, no platform APIs beyond URL, so both builds compile it unchanged.
// Every rule that decides which record wins or survives lives here, because
// two clients applying different rules is how data gets lost.

export const EPOCH = '1970-01-01T00:00:00.000Z';
export const SYNC_PAGE = 200;

interface Timestamped {
  id: string;
  createdAt: string;
  updatedAt?: string;
  editedAt?: string;
  deletedAt?: string;
}

export interface DedupLink extends Timestamped {
  url: string;
  originalUrl?: string;
  tags?: string[];
  collectionId?: string;
  pinned?: boolean;
  resurfaceEnabled?: boolean;
  resurfaceIntervalIdx?: number;
  nextResurfaceAt?: string;
  reminderChoice?: string;
}

// ── time / LWW ─────────────────────────────────────────────────────────────

export function isoMs(iso: string | undefined): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return isNaN(t) ? 0 : t;
}

/** The conflict clock: when the record was last edited on some device. */
export function editedMs(r: Timestamped): number {
  return isoMs(r.editedAt ?? r.updatedAt ?? r.createdAt);
}

/**
 * Whether an incoming server row should replace the local copy. Ties go to
 * the server: it has already applied its own deterministic tie-break, so
 * adopting its version is what makes every device converge.
 */
export function remoteWins(remote: Timestamped, local: Timestamped | null | undefined): boolean {
  if (!local) return true;
  return editedMs(remote) >= editedMs(local);
}

// ── pull cursor ────────────────────────────────────────────────────────────

/** Keyset position on the server's (updated_at, id). `ts` is kept as the exact
 * server string (microsecond precision) and never round-tripped through Date. */
export interface Cursor {
  ts: string;
  id: string;
}

export interface PullCursor {
  links: Cursor;
  collections: Cursor;
}

export function parseCursor(raw: string | null | undefined): Cursor {
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.ts === 'string' && typeof parsed.id === 'string') return parsed;
    } catch {
      // Legacy bare timestamp. '' sorts before every id, so resuming at
      // (ts, '') neither skips nor re-fetches a page.
      return { ts: raw, id: '' };
    }
  }
  return { ts: EPOCH, id: '' };
}

export function advanceCursor(cursor: Cursor, rows: { id: string; updated_at: string }[]): Cursor {
  if (rows.length === 0) return cursor;
  const last = rows[rows.length - 1];
  return { ts: last.updated_at, id: last.id };
}

// ── retry ──────────────────────────────────────────────────────────────────

export const BACKOFF_BASE_MS = 30_000;
export const BACKOFF_MAX_MS = 15 * 60_000;

/** Delay before the next timer-driven retry after `failures` consecutive
 * failures (0 = healthy). Full jitter keeps a fleet of devices from retrying
 * in lockstep after an outage. `rand` is injectable for tests. */
export function backoffMs(failures: number, rand: () => number = Math.random): number {
  if (failures <= 0) return 0;
  const ceiling = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (failures - 1));
  return Math.round(ceiling / 2 + (ceiling / 2) * rand());
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// ── URL identity ───────────────────────────────────────────────────────────

const TRACKING_PARAM = /^(utm_\w+|fbclid|gclid|dclid|msclkid|mc_eid|igshid|si)$/i;

/**
 * Dedup identity for a URL. Deliberately self-contained (no normalize-url):
 * the two clients bundle different major versions of that library, and the
 * whole point of this key is that both compute it identically.
 */
export function canonicalKey(input: string): string {
  const raw = (input ?? '').trim();
  if (!raw) return '';
  let u: URL;
  try {
    // A scheme is `name:` not followed by a digit (`host:8080` is a port).
    u = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return raw.toLowerCase();
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return raw.toLowerCase();

  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const port = u.port && u.port !== '80' && u.port !== '443' ? `:${u.port}` : '';

  let path = u.pathname.replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (path === '/') path = '';

  const params: [string, string][] = [];
  u.searchParams.forEach((v, k) => {
    if (!TRACKING_PARAM.test(k)) params.push([k, v]);
  });
  params.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
  const query = params.length
    ? '?' + params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
    : '';

  return `${host}${port}${path}${query}`;
}

export function dedupKeys(link: DedupLink): string[] {
  const keys = new Set<string>();
  const a = canonicalKey(link.url);
  if (a) keys.add(`k:${a}`);
  if (link.originalUrl) {
    const b = canonicalKey(link.originalUrl);
    if (b) keys.add(`k:${b}`);
  }
  return [...keys];
}

// ── duplicate resolution ───────────────────────────────────────────────────

class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let r = x;
    while (this.parent.get(r) !== r) r = this.parent.get(r)!;
    let cur = x;
    while (cur !== r) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, r);
      cur = next;
    }
    return r;
  }
  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/**
 * Survivor order: earliest createdAt, then smallest id. Only immutable fields,
 * on purpose: two devices can hold different versions of the same record (one
 * has seen a tag edit, one hasn't), and any mutable criterion lets them pick
 * different survivors and tombstone every copy. With a fixed total order, the
 * survivor of any subset of a group is never killed by a device that sees the
 * whole group. What made a copy "richer" is carried over by mergeIntoSurvivor.
 */
export function survivorOrder(a: Timestamped, b: Timestamped): number {
  const d = isoMs(a.createdAt) - isoMs(b.createdAt);
  if (d !== 0) return d;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export interface DedupGroup<L extends DedupLink> {
  survivor: L;
  losers: L[];
  /** Fields to write onto the survivor (empty when nothing changes). */
  changes: Partial<DedupLink>;
}

/** Union of the losers' user data onto the survivor, filling only gaps. */
export function mergeIntoSurvivor(survivor: DedupLink, losers: DedupLink[]): Partial<DedupLink> {
  const changes: Partial<DedupLink> = {};
  const tags = new Set(survivor.tags ?? []);
  for (const l of losers) for (const t of l.tags ?? []) tags.add(t);
  const before = survivor.tags ?? [];
  if (tags.size !== new Set(before).size) changes.tags = [...tags];

  if (!survivor.collectionId) {
    const withCol = losers.find((l) => l.collectionId);
    if (withCol) changes.collectionId = withCol.collectionId;
  }
  if (!survivor.pinned && losers.some((l) => l.pinned)) changes.pinned = true;
  if (!survivor.resurfaceEnabled) {
    const r = losers.find((l) => l.resurfaceEnabled);
    if (r) {
      changes.resurfaceEnabled = true;
      changes.resurfaceIntervalIdx = r.resurfaceIntervalIdx;
      changes.nextResurfaceAt = r.nextResurfaceAt;
      changes.reminderChoice = r.reminderChoice;
    }
  }
  return changes;
}

/**
 * Groups live links that share any dedup key and picks one survivor per
 * group. `extraKeys` lets a client add its own identity keys (mobile adds its
 * SQLite url_key) — extra keys can only enlarge groups, which the survivor
 * order above makes safe.
 */
export function planDedupe<L extends DedupLink>(
  links: L[],
  extraKeys?: (link: L) => string[],
): DedupGroup<L>[] {
  const live = links.filter((l) => !l.deletedAt);
  if (live.length < 2) return [];
  const uf = new UnionFind();
  for (const link of live) {
    uf.find(`id:${link.id}`);
    for (const key of dedupKeys(link)) uf.union(`id:${link.id}`, key);
    for (const key of extraKeys?.(link) ?? []) uf.union(`id:${link.id}`, `x:${key}`);
  }
  const groups = new Map<string, L[]>();
  for (const link of live) {
    const root = uf.find(`id:${link.id}`);
    const g = groups.get(root);
    if (g) g.push(link);
    else groups.set(root, [link]);
  }
  const out: DedupGroup<L>[] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const sorted = [...g].sort(survivorOrder);
    const survivor = sorted[0];
    const losers = sorted.slice(1);
    out.push({ survivor, losers, changes: mergeIntoSurvivor(survivor, losers) });
  }
  return out;
}

// ── starter collections ────────────────────────────────────────────────────

/**
 * Starter collections, identical on every client. Fixed ids so two devices
 * seeding independently converge on the same rows, and an EPOCH edit time so
 * any real edit (a rename, a delete) always beats a fresh seed. Clients seed
 * only after their first successful pull, and only if the account has no
 * collections at all.
 */
export const DEFAULT_COLLECTIONS: readonly { id: string; name: string; color: string; sortOrder: number }[] = [
  { id: 'col_default_reading', name: 'Reading queue', color: '#2563eb', sortOrder: 0 },
  { id: 'col_default_research', name: 'Research vault', color: '#059669', sortOrder: 1 },
  { id: 'col_default_design', name: 'Design files', color: '#7c3aed', sortOrder: 2 },
  { id: 'col_default_inbox', name: 'Inbox', color: '#ea580c', sortOrder: 3 },
];

export function defaultCollectionRecords(): {
  id: string; name: string; color: string; sortOrder: number;
  createdAt: string; updatedAt: string; editedAt: string;
}[] {
  return DEFAULT_COLLECTIONS.map((c) => ({ ...c, createdAt: EPOCH, updatedAt: EPOCH, editedAt: EPOCH }));
}
