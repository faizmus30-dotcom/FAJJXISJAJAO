# Secret Chat Security Status

This archive is a preparation build, NOT a production-secured release.

## Preserved integration behavior
- OnlineStory's `faizanji` search trigger opens the integrated `/secret-chat` route.
- The actual existing chat app is used; it is not a recreated mockup.
- Chat message prefetch does not start while the passcode screen is visible; it starts only after the UI reports an unlock.
- OnlineStory's bookstore search disables browser autocomplete/history suggestions.
- The chat header's own back arrow returns to the chat lock screen.

## Verified live data baseline (8 December 2026)
- 114,874 rows in `public.chat_messages`.
- 3,599 objects in `chat-media` and 60 objects in `music`.
- 2 rows in `public.chat_settings`.
- These are read-only live counts, not a backup. The ZIP does not include chat history or media.

## Production security blockers
- `src/site/lib/client-auth.ts` still contains the old client-side passcode implementation and must be replaced by server-verified authentication before deployment.
- The Supabase project has permissive anonymous policies and public media storage. Existing chat code performs direct client-side database, realtime, and storage operations. Locking those policies before migrating every operation to a protected server/JWT design would break the chat; leaving them open means chat data is not private from someone who knows the public project URL/key.
- A server-side passcode secret and session-signing/auth configuration must be set outside the repository.
- Full database and Storage backups must be created and restored/tested in a separate staging project before any live security changes.

No live database or Storage data/policies/functions were modified. No production deployment was performed. See `ops/CHAT_DATA_BACKUP_REQUIRED.md` and `ops/verify-chat-preservation.sql`.


## Backup preparation
- Added local PowerShell + Node.js tooling to export the PostgreSQL database and both Storage buckets (`chat-media`, `music`).
- Storage export paginates list results, recursively traverses folders, records byte sizes and SHA-256 hashes, and fails on partial downloads.
- This tooling has not been run against production. No backup is claimed to exist until the user runs it locally and successfully restores/tests it in staging.
