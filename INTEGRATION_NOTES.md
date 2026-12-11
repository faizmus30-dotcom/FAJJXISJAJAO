# OnlineStory + Secret Chat integration

## Entry flow
- OnlineStory remains the primary application and bookstore.
- Submitting `faizanji` in the existing search overlay opens the existing `/secret-chat` route after the portal transition.
- Other search terms continue through the normal bookstore search UI.
- The secret-chat route mounts the original chat app, lockscreen, providers, message engine, media tools, stickers/GIFs, and chat pages from `src/site/`.

## Chat styling isolation
- Chat source components were retained from the supplied original chat project.
- Chat styles are scoped to `.secret-chat-root` where they would otherwise change document-wide styles, so OnlineStory typography remains separate.
- The original chat font families (Cormorant Garamond, Dancing Script, Great Vibes, Geist Mono) are loaded by the root document and the chat root uses Cormorant Garamond as its base font.

## Supabase
- Chat client points to project `thcorbmxxnverahxtvox` (`https://thcorbmxxnverahxtvox.supabase.co`).
- The browser uses the project's public anon key only. Never add a service-role or secret key to this project.
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` can override the fallback values at deploy time.
- No database rows, storage objects, policies, or Edge Functions were modified by this integration.

## Build verification
- Source parity was checked against the supplied original chat source: all chat source files are present; only the intentionally scoped stylesheet and Supabase project client config differ.
- Dependency installation timed out in this environment, so a full Vite production build and browser-level end-to-end test could not be completed here.
