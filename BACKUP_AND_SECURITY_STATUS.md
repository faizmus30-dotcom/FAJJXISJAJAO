# Data preservation and security migration — status

## Production data must remain untouched

This package does not contain a database dump or copies of Storage objects. No production rows, policies, buckets, functions, or secrets were changed while preparing it.

Latest read-only live baseline checked 8 December 2026:
- `public.chat_messages`: **114,874 rows**
- `public.chat_settings`: **2 rows**
- Storage `chat-media`: **3,599 objects**
- Storage `music`: **60 objects**

These counts are a snapshot only; the chat may continue receiving messages and media.

## Local backup procedure

Requirements: Node.js, dependencies installed (`npm install`), PostgreSQL client tools (`pg_dump`), and the database connection string plus Supabase service-role key. Keep both secrets only in a local terminal session. Never paste them into ChatGPT, commit them, or put them in the ZIP.

1. Open PowerShell in `backup-tools`.
2. Set the environment variables for that terminal only:
   - `$env:SUPABASE_DB_URL = '<PostgreSQL connection string>'`
   - `$env:SUPABASE_URL = 'https://thcorbmxxnverahxtvox.supabase.co'`
   - `$env:SUPABASE_SERVICE_ROLE_KEY = '<service-role key>'`
3. Run `./backup-windows.ps1`.
4. The script creates a timestamped directory with a PostgreSQL custom-format dump, downloaded objects from both buckets, a Storage manifest with byte sizes and SHA-256 hashes, and a SHA-256 file inventory.
5. Store the backup in two secure locations. Restore `database.dump` to a separate staging Supabase project and compare counts. Verify every object hash and open representative media from each bucket.

The Storage exporter paginates list results in batches of 1,000 and recursively traverses folders. It intentionally fails on download errors or existing output files rather than silently producing a partial/overwritten backup.

## Do not proceed to production security changes until

- The database dump completes successfully.
- Every Storage object in both buckets is downloaded and represented in the manifest.
- SHA-256 checksums validate.
- The database is restored into a separate staging project and key counts/distributions match.
- Representative images, videos, voice notes, stickers, GIFs, music, realtime, edits, reactions, and replies work in staging.

## Security work still required

- Replace browser-side passcode verification with server-side verification and persistent three-attempt lockout.
- Migrate every direct database query, Realtime subscription, Storage upload/download, and settings operation to a protected authenticated session model before tightening RLS.
- Review public Storage exposure, existing RLS policies, and Edge Functions; do not blanket-revoke policies because the current frontend relies on direct Supabase operations.
- Set passcode hashes and server secrets only in Supabase/hosting secret storage, never in source code or this archive.
- Test the full integrated app against staging before any production change.

No verified off-project backup has been created by this preparation work. No live security policy changes or production deployment have been performed.
