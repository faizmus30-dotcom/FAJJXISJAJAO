// Display-time media URL helpers. Never rewrite rows in the database:
// favorite JSON and chat_messages keep the original URL, and we only swap
// the dead host when something is about to be shown.
import { SUPABASE_URL } from "./supabase";

const OLD_HOST = "rwxhjmgeeuygielnykll.supabase.co";

/** Point a paused-project storage URL at the live project. Path and query stay. */
export function resolveMediaUrl<T extends string | null | undefined>(url: T): T {
  if (!url) return url;
  if (url.startsWith("blob:") || url.startsWith("data:")) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (parsed.hostname !== OLD_HOST) return url;
  const live = new URL(SUPABASE_URL);
  parsed.protocol = live.protocol;
  parsed.host = live.host;
  return parsed.toString() as T;
}

/** Stable identity for "the same file" across the old and new hosts. */
export function mediaPathKey(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(resolveMediaUrl(url) || url).pathname;
  } catch {
    return "";
  }
}

const GIPHY_ID = /^[A-Za-z0-9]{6,}$/;

/**
 * Last-resort GIPHY URL (`https://i.giphy.com/{id}.gif`).
 * Returns null when the URL is not GIPHY, the id is a `v1.…` token, or it
 * already is the canonical file — so an `<img onError>` cannot loop.
 */
export function giphyCanonical(url: string | null | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "giphy.com" && !host.endsWith(".giphy.com")) return null;
  const segs = parsed.pathname.split("/").filter(Boolean);
  for (let i = segs.length - 1; i >= 0; i--) {
    const raw = segs[i].replace(/\.(gif|webp|mp4|jpe?g|png)$/i, "");
    if (raw.startsWith("v1.")) continue;
    if (!GIPHY_ID.test(raw)) continue;
    if (parsed.hostname === "i.giphy.com" && parsed.pathname === `/${raw}.gif`) return null;
    return `https://i.giphy.com/${raw}.gif`;
  }
  return null;
}

/** One-shot `<img onError>`: try the canonical GIPHY file, then stop. */
export function giphyImgFallback(img: HTMLImageElement): void {
  if (img.dataset.fallback === "1") return;
  const next = giphyCanonical(img.currentSrc || img.src);
  if (!next) return;
  img.dataset.fallback = "1";
  img.src = next;
}
