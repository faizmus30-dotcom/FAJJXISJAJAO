# Chat data preservation — required before production security changes

## Read-only baseline checked on 8 December 2026

The connected Supabase project `thcorbmxxnverahxtvox` returned:

- `public.chat_messages`: **114,834 rows**
- `storage.objects` in `chat-media`: **3,599 objects**
- `storage.objects` in `music`: **60 objects**
- `public.chat_settings`: **2 rows**

This is a live count check, **not a backup**. No database rows, storage objects, RLS policies, buckets, or Edge Functions were changed during preparation. The ZIP does not contain the 114,834 messages or the 3,659 stored objects.

## Non-negotiable sequence

1. Create a complete database backup using Supabase's supported backup/PITR or `pg_dump` workflow, including schema, data, functions, triggers, policies, and grants. Store it outside the live project.
2. Export both Storage buckets, preserving object paths and metadata. Verify every downloaded object by byte size and SHA-256 checksum.
3. Run `ops/verify-chat-preservation.sql` before migration and save the results.
4. Restore into a separate staging Supabase project. Do not experiment on the live project.
5. Compare row counts, sender/type distributions, timestamp range, settings, object counts, and checksums. Test images, videos, voice notes, stickers, GIFs, music, realtime, edits, reactions, and replies.
6. Only after a successful restore and user approval should a staged authentication/RLS migration be planned. Never simply disable the existing anonymous policies: the current frontend relies on direct Supabase data, realtime, and storage operations.
7. Keep the original project untouched as rollback until the secured version is proven and explicitly approved.

## What is not done

- No verified off-project backup has been created.
- No complete Storage export has been created.
- The current passcode check is still client-side; a determined visitor can inspect or bypass it.
- Existing anonymous database and Storage access is not yet replaced with a complete authenticated access model.
- No production deployment or live security-policy changes have been made.

**Do not describe this archive as production-secure. Do not deploy it as a security fix.** It is a preserved integration/preparation build plus a preservation checklist and read-only verification SQL.
