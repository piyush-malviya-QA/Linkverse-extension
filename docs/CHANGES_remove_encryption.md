# Remove encryption from the extension (match app: no E2E, no passphrase)

Date: 2026-07-01

## Why
The mobile app dropped end-to-end encrypted sync today (see the app repo's
`docs/CHANGES_remove_encryption.md`, migration
`supabase/migrations/20260701000000_sync_plaintext.sql`): records are now
stored server-side as plaintext JSON, privacy enforced by Supabase row-level
security (row ownership), not by a client-held key. The extension still had
the old E2E master-key/passphrase system fully wired into its cloud sync
(`ciphertext`/`nonce` columns, a passphrase gate in the popup). That system
was pointed at the OLD `sync_e2e` schema — after the app's plaintext migration
ships, the extension's sync would have broken outright (selecting/upserting
columns that no longer exist). This change brings the extension in line with
the app: no E2E encryption, no passphrase, plaintext `data` sync, same as
mobile.

## Verified before changing
- Read the app's `utils/db.ts`, `utils/sync/syncEngine.ts`,
  `components/SyncProvider.tsx`, and the `20260701000000_sync_plaintext.sql`
  migration directly — confirmed the app's local-DB SQLCipher encryption and
  E2E sync/passphrase code are both gone, and cloud rows are now
  `{id, user_id, data (jsonb), updated_at, deleted_at}`.
- Checked the file permissions on every extension file touched
  (`ls -la`, `[ -w ]`) before editing — all writable directly.
- Queried the live Supabase project (`wiydzctrxqkwasmbouzt`) with
  `list_tables` / `list_migrations`: **the plaintext migration has NOT been
  applied to the live database yet.** `links`/`collections` still have
  `ciphertext`/`nonce`/`key_version`, and `user_keys` still exists. Only
  `create_device_sync_state` (2026-07-01) has actually run. This means the
  app's own mobile sync code (which already queries a `data` column) will
  also fail against the current live schema until
  `20260701000000_sync_plaintext.sql` is pushed. **This extension change
  mirrors the app's code intent, not the currently-deployed database** — both
  will need that migration applied before cloud sync works again anywhere.

## Changes

### Deleted (mirrors the app deleting `utils/crypto.ts` / `utils/keyManager.ts`)
- `src/shared/crypto.ts` — AES-256-GCM + PBKDF2 E2E primitives (@noble).
- `src/shared/keyManager.ts` — master-key setup/unlock via Supabase `user_keys`.
- `src/shared/masterKeyStore.ts` — SW-safe cached-key storage.
- `src/shared/crypto.test.ts` — tests for the deleted module.
- `src/popup/components/SyncPassphraseGate.tsx` — the popup's "set/unlock
  sync passphrase" modal.
- `@noble/ciphers`, `@noble/hashes` removed from `package.json` (not pruned
  from `node_modules`/lockfile in this sandbox — run `npm install` locally).

### Cloud sync now stores readable JSON
- `src/background/sync/restClient.ts` — `RemoteRow`/`UploadRow` now carry a
  `data` field instead of `ciphertext`/`nonce`/`key_version`; `COLS` changed
  to `id,data,updated_at,deleted_at`. Added `reportDeviceSynced(userId,
  deviceId)` — a REST-only (no supabase-js) heartbeat POST to
  `device_sync_state`, matching the mobile app's new per-device sync status
  feature.
- `src/background/sync/syncEngine.ts` — `runSync()` no longer checks for a
  cached master key (was returning `{ok:false, reason:'locked'}` whenever no
  passphrase had been entered — sync now always runs once signed in).
  `applyRow()`/`pushKind()` read/write `row.data` directly instead of
  `encryptRecord`/`decryptRecord`. `pull()` now returns whether any row was
  actually applied so `dedupeLinks()` only runs when something changed
  (mirrors the app's `pullTable()` change). After a successful cycle, calls
  the new `reportDeviceSynced` (best-effort, never fails the sync).
- `src/shared/deviceId.ts` (new) — stable per-install id cached in
  `chrome.storage.local`, used only to label this device in
  `device_sync_state`. Mirrors the app's `utils/idGenerator.ts` `getAppId()`.
- `src/popup/App.tsx` — removed the `SyncPassphraseGate` render + import.
  Added a plain "sync then reload" effect on session change (`SYNC_NOW` →
  `init()`), replacing what the gate used to do after unlocking. No modal,
  no passphrase prompt.
- `src/shared/supabase.ts` — stale header comment ("Auth + E2E-encrypted
  sync") corrected to describe the plaintext + RLS model.

### Not changed (out of scope for this pass)
- `src/background/index.ts` — the sync alarm was already `periodInMinutes:
  10`; no change needed to match the app's efficiency pass there.
- `docs/FEATURES.md` §6 documents a *different*, already-fully-removed
  WebSocket/QR pairing sync system (`wsSyncProvider.ts`, `pairingInfo.ts`,
  etc. — confirmed none of those files exist in `src/`). That section was
  already correctly marked historical before this change and is unrelated to
  the REST/Supabase cloud sync touched here. The doc predates the REST cloud
  sync feature entirely (§9 still claims "link storage is not synced," which
  is no longer true) — flagging as a pre-existing staleness issue, not fixed
  here since it's a larger doc rewrite outside this pass's scope.

## Verification
- `npx tsc --noEmit` — zero errors.
- Grepped `src/` for `passphrase|E2E|end-to-end|ciphertext|encrypt|keyManager|
  masterKeyStore|SyncPassphraseGate|@noble` — no remaining references outside
  the new, accurate comments describing the plaintext model.
- Could **not** run `vitest` or the custom `test/runner.ts` in this sandbox:
  both fail on a pre-existing native-binary platform mismatch (node_modules
  built for `darwin-arm64`, sandbox is `linux-arm64` — `rolldown`/`esbuild`
  binaries missing for linux-arm64). This is an environment issue unrelated
  to these changes; recommend running `npm test` on the actual dev machine to
  confirm.

## Follow-ups
- Apply `supabase/migrations/20260701000000_sync_plaintext.sql` to the live
  `wiydzctrxqkwasmbouzt` project — cloud sync (mobile AND extension) will
  error against the current live schema until this runs.
- Run `npm install` in `extension/` to prune `@noble/*` from
  `node_modules`/`package-lock.json`.
- Consider a full rewrite of `docs/FEATURES.md` §9 (and adding a proper
  section for the REST cloud sync) — it currently understates what the
  extension actually does.
