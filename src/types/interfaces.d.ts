export interface Link {
  id: string;
  url: string;
  originalUrl?: string;
  status: 'ok' | 'dead' | 'unknown';
  errorDetail?: 'auth_gated' | 'bot_blocked' | 'rate_limited'
    | 'bad_request' | 'timeout' | 'connection_failed';
  title: string;
  description: string;
  domain: string;
  platform?: string;
  image?: string;
  // ISO timestamp `image`'s signed CDN URL expires at, if it's a signed URL
  // (Instagram/fbcdn `oe`, CloudFront/S3 `Expires`) — parsed once at save/
  // refresh time and stored here so a stale link doesn't need its URL
  // re-parsed just to know it's stale. Mirrors Linkverse/interfaces/interfaces.d.ts.
  imageExpiresAt?: string;
  favicon?: string;
  createdAt: string;
  lastCheckedAt?: string;
  pinned?: boolean;
  state?: 'unread' | 'archived';
  tags?: string[];
  author?: string;
  ignored?: boolean;
  collectionId?: string;
  resurfaceEnabled?: boolean;
  resurfaceIntervalIdx?: number;
  lastSurfacedAt?: string;
  nextResurfaceAt?: string;
  reminderChoice?: 'tomorrow' | '1week' | '1month';
  readAt?: string;
  skipResurface?: boolean;
  notificationId?: string;
  // Sync metadata (cross-device). updatedAt is set on every local mutation and
  // reconciled to the server value after sync; deletedAt is a soft-delete tombstone.
  updatedAt?: string;
  deletedAt?: string;
}

export interface Collection {
  id: string;
  name: string;
  color?: string;
  sortOrder?: number;
  createdAt: string;
  // Sync metadata (cross-device); see Link above.
  updatedAt?: string;
  deletedAt?: string;
}

export interface SearchFilters {
  query?: string;
  tag?: string;
  collectionId?: string | null;
  domain?: string;
}
