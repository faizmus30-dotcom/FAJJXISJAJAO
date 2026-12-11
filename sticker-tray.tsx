// Instagram-style sticker tray: dark sheet with grab handle, rounded search,
// tabs (Recents · My Stickers · Stickers · GIFs), 4-column sticker grid.
// Drag up for full height, swipe down to close. A tapped sticker shrinks,
// then flies into the chat with a little bounce.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { haptics } from "@/site/lib/haptics.ts";
import {
  giphy,
  isGiphyConfigured,
  giphyPreviewUrl,
  giphySendUrl,
  giphyRateLimitedUntil,
  GiphyRateLimitError,
  GIPHY_PAGE_SIZE,
  type GiphyItem,
  type GiphyKind,
} from "@/site/lib/giphy.ts";
import {
  listCustomStickers,
  uploadCustomSticker,
  deleteCustomSticker,
  listFavorites,
  addFavorite,
  removeFavorite,
  listHidden,
  hideFromCollection,
  unhideSticker,
  getRecents,
  pushRecent,
  stickerId,
  type HiddenMark,
  type StickerRef,
} from "@/site/lib/stickers.ts";
import { giphyImgFallback, mediaPathKey, resolveMediaUrl } from "@/site/lib/media-url.ts";
import { blobHash, type StickerExport } from "@/site/lib/sticker-image.ts";
import { IconPlus, IconSearch } from "./icons.tsx";

const StickerEditor = lazy(() => import("@/site/components/sticker-editor.tsx"));

export type TrayTab = "recents" | "mine" | "stickers" | "gifs";
const TABS: { id: TrayTab; label: string }[] = [
  { id: "recents", label: "Recents" },
  { id: "mine", label: "My Stickers" },
  { id: "stickers", label: "Stickers" },
  { id: "gifs", label: "GIFs" },
];

interface Props {
  open: boolean;
  initialTab?: TrayTab;
  replyingTo: string | null;
  onClose: () => void;
  onSend: (url: string, kind: "sticker" | "gif") => void;
}

function Cell({
  r,
  onTap,
  onLong,
  suppressRef,
}: {
  r: StickerRef;
  onTap: (rect: DOMRect) => void;
  onLong?: () => void;
  suppressRef: MutableRefObject<number>;
}) {
  const t = useRef({ timer: 0, fired: false, x: 0, y: 0, down: 0, moved: false });
  const armLong = () => {
    if (t.current.fired || !onLong) return;
    t.current.fired = true;
    suppressRef.current = Date.now() + 700;
    haptics.medium();
    onLong();
  };
  const src = resolveMediaUrl(r.url) || r.url;
  return (
    <motion.button
      type="button"
      className="ig-tray-cell"
      data-kind={r.kind}
      whileTap={{ scale: 0.82 }}
      transition={{ type: "spring", stiffness: 600, damping: 24 }}
      onPointerDown={(e) => {
        t.current.fired = false;
        t.current.moved = false;
        t.current.down = Date.now();
        t.current.x = e.clientX;
        t.current.y = e.clientY;
        if (!onLong) return;
        t.current.timer = window.setTimeout(armLong, 480);
      }}
      onPointerMove={(e) => {
        if (Math.hypot(e.clientX - t.current.x, e.clientY - t.current.y) > 12) {
          t.current.moved = true;
          clearTimeout(t.current.timer);
          t.current.timer = 0;
        }
      }}
      onPointerUp={() => {
        clearTimeout(t.current.timer);
        t.current.timer = 0;
        if (!t.current.moved && Date.now() - t.current.down >= 420) armLong();
      }}
      onPointerCancel={() => {
        clearTimeout(t.current.timer);
        t.current.timer = 0;
        // iOS cancels the pointer during a long-press. That is not a tap.
        if (!t.current.moved && Date.now() - t.current.down >= 420) armLong();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        clearTimeout(t.current.timer);
        t.current.timer = 0;
        armLong();
      }}
      onClick={(e) => {
        const held = Date.now() - t.current.down >= 420;
        if (t.current.fired || t.current.moved || held || Date.now() < suppressRef.current) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        onTap(e.currentTarget.getBoundingClientRect());
      }}
      data-testid="sticker-cell"
    >
      <img
        src={src}
        alt={r.title ?? ""}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={(e) => giphyImgFallback(e.currentTarget)}
      />
    </motion.button>
  );
}

type HiddenSets = { ids: Set<string>; paths: Set<string> };
const EMPTY_HIDDEN: HiddenSets = { ids: new Set(), paths: new Set() };

function hiddenSets(marks: HiddenMark[]): HiddenSets {
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const m of marks) {
    if (m.id) ids.add(m.id);
    if (m.path) paths.add(m.path);
  }
  return { ids, paths };
}

function isHiddenRef(r: StickerRef, h: HiddenSets): boolean {
  if (h.ids.has(r.id)) return true;
  const path = mediaPathKey(r.url);
  return !!path && h.paths.has(path);
}

function dropHidden(h: HiddenSets, id: string, path: string): HiddenSets {
  const ids = new Set(h.ids);
  const paths = new Set(h.paths);
  if (id) ids.delete(id);
  if (path) paths.delete(path);
  return { ids, paths };
}

export default function StickerTray({ open, initialTab, replyingTo, onClose, onSend }: Props) {
  const [tab, setTab] = useState<TrayTab>("stickers");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<GiphyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [limitUntil, setLimitUntil] = useState(0);
  const [favorites, setFavorites] = useState<StickerRef[]>([]);
  const [customs, setCustoms] = useState<StickerRef[]>([]);
  const [hidden, setHidden] = useState<HiddenSets>(EMPTY_HIDDEN);
  const [recents, setRecents] = useState<StickerRef[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [menu, setMenu] = useState<{ ref: StickerRef; custom: boolean; mine: boolean } | null>(null);
  const [editorFile, setEditorFile] = useState<File | null>(null);
  const [fly, setFly] = useState<{ src: string; rect: DOMRect; key: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const reqRef = useRef(0);
  const moreLock = useRef(false);
  const drag = useDragControls();
  const suppressRef = useRef(0);
  const collapsedY = typeof window !== "undefined" ? Math.round(window.innerHeight * 0.36) : 300;

  const favIds = useMemo(() => new Set(favorites.map((f) => f.id)), [favorites]);
  const favPaths = useMemo(() => new Set(favorites.map((f) => mediaPathKey(f.url)).filter(Boolean)), [favorites]);
  const customPaths = useMemo(() => {
    const m = new Map<string, StickerRef>();
    for (const c of customs) {
      const p = mediaPathKey(c.url);
      if (p) m.set(p, c);
    }
    return m;
  }, [customs]);
  const mine = useMemo(() => {
    const seen = new Set<string>();
    return [...favorites, ...customs].filter((r) => {
      if (isHiddenRef(r, hidden)) return false;
      let key = r.id;
      try { key = new URL(r.url).pathname; } catch { /* keep id */ }
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [favorites, customs, hidden]);

  const openMenu = (r: StickerRef, fromMine: boolean) => {
    suppressRef.current = Date.now() + 700;
    const path = mediaPathKey(r.url);
    setMenu({ ref: r, custom: customPaths.has(path), mine: fromMine });
  };

  useEffect(() => {
    if (!open) return;
    setRecents(getRecents());
    setExpanded(false);
    if (initialTab) setTab(initialTab);
    else setTab(getRecents().length ? "recents" : "stickers");
    void Promise.all([listFavorites(), listCustomStickers(), listHidden()]).then(([f, c, h]) => {
      setFavorites(f);
      setCustoms(c);
      setHidden(hiddenSets(h));
    });
  }, [open, initialTab]);

  const giphyKind: GiphyKind | null = tab === "gifs" ? "gifs" : tab === "stickers" ? "stickers" : null;

  const load = useCallback(async (kind: GiphyKind, q: string, offset: number) => {
    if (!isGiphyConfigured) { setError("GIF search isn't set up."); return; }
    const known = giphyRateLimitedUntil(kind);
    if (known) { setLimitUntil(known); return; }
    const id = offset === 0 ? ++reqRef.current : reqRef.current;
    if (offset === 0) { setLoading(true); setError(""); setLimitUntil(0); }
    try {
      const r = q.trim() ? await giphy.search(kind, q, offset, "pg") : await giphy.trending(kind, offset, "pg");
      if (id !== reqRef.current) return;
      setItems((prev) => {
        if (offset === 0) return r.data;
        const ids = new Set(prev.map((p) => p.id));
        return [...prev, ...r.data.filter((d) => !ids.has(d.id))];
      });
      const total = r.pagination?.total_count;
      setHasMore(r.data.length >= GIPHY_PAGE_SIZE && (total === undefined || offset + r.data.length < total));
      if (offset === 0) scrollRef.current?.scrollTo({ top: 0 });
    } catch (e) {
      if (id !== reqRef.current) return;
      if (e instanceof GiphyRateLimitError) setLimitUntil(e.retryAt);
      else setError(e instanceof Error ? e.message : "Couldn't load. Try again.");
      setHasMore(false);
    } finally {
      if (id === reqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !giphyKind) return;
    const t = setTimeout(() => { void load(giphyKind, query, 0); }, query.trim() ? 350 : 0);
    return () => clearTimeout(t);
  }, [open, giphyKind, query, load]);

  useEffect(() => {
    const root = scrollRef.current;
    const target = sentinelRef.current;
    if (!open || !giphyKind || !root || !target || !hasMore) return;
    const io = new IntersectionObserver((en) => {
      if (!en.some((x) => x.isIntersecting) || moreLock.current) return;
      moreLock.current = true;
      void load(giphyKind, query, items.length).finally(() => { moreLock.current = false; });
    }, { root, rootMargin: "0px 0px 400px 0px" });
    io.observe(target);
    return () => io.disconnect();
  }, [open, giphyKind, hasMore, items.length, query, load]);

  const pick = (r: StickerRef, rect: DOMRect) => {
    haptics.medium();
    pushRecent(r);
    setFly({ src: r.url, rect, key: Date.now() });
    onSend(r.url, r.kind);
    onClose();
  };

  const forgetLocal = (id: string, path: string) => {
    setHidden((h) => dropHidden(h, id, path));
  };

  const saveSticker = async (r: StickerRef) => {
    const path = mediaPathKey(r.url);
    forgetLocal(r.id, path);
    setFavorites((p) => (p.some((f) => f.id === r.id) ? p : [r, ...p]));
    const [ok] = await Promise.all([addFavorite(r), unhideSticker(r.id, path)]);
    if (!ok) setFavorites((p) => p.filter((f) => f.id !== r.id));
  };

  const unsave = async (r: StickerRef) => {
    const path = mediaPathKey(r.url);
    const favs = favorites.filter((f) => f.id === r.id || (!!path && mediaPathKey(f.url) === path));
    const customHits = customs.filter((c) => !!path && mediaPathKey(c.url) === path);
    const snapshot = { favorites, customs, hidden };
    setFavorites((p) => p.filter((f) => !favs.some((x) => x.id === f.id) && f.id !== r.id && !(path && mediaPathKey(f.url) === path)));
    setHidden((h) => {
      const ids = new Set(h.ids);
      const paths = new Set(h.paths);
      ids.add(r.id);
      favs.forEach((f) => ids.add(f.id));
      customHits.forEach((c) => ids.add(c.id));
      if (path) paths.add(path);
      return { ids, paths };
    });
    const jobs: Promise<boolean>[] = [];
    const favIdsToDrop = new Set(favs.map((f) => f.id));
    if (favIdsToDrop.size === 0) favIdsToDrop.add(r.id);
    // A GIPHY-only favorite has no custom object — removing the JSON is enough.
    // A custom that shares the path must be hidden or listCustomStickers brings it back.
    if (favs.length > 0 || customHits.length === 0) {
      favIdsToDrop.forEach((id) => jobs.push(removeFavorite(id)));
    }
    customHits.forEach((c) => jobs.push(hideFromCollection(c.id, path || mediaPathKey(c.url))));
    const results = await Promise.all(jobs);
    if (results.length > 0 && results.every((ok) => !ok)) {
      setFavorites(snapshot.favorites);
      setCustoms(snapshot.customs);
      setHidden(snapshot.hidden);
    }
  };

  const upload = async (out: StickerExport): Promise<StickerRef | null> => {
    setBusy(true);
    try {
      const url = await uploadCustomSticker(out.blob, { hash: await blobHash(out.blob) });
      if (!url) return null;
      const ref: StickerRef = { id: stickerId(url), url, kind: "sticker", title: "Custom sticker" };
      setCustoms((p) => (p.some((c) => c.id === ref.id) ? p : [ref, ...p]));
      return ref;
    } finally {
      setBusy(false);
    }
  };

  const grid = (refs: StickerRef[], empty: string, allowMenu: boolean) =>
    refs.length === 0 ? (
      <p className="ig-tray-empty">{empty}</p>
    ) : (
      <div className="ig-tray-grid" data-gifs={tab === "gifs" ? "" : undefined}>
        {refs.map((r) => (
          <Cell key={r.id} r={r} suppressRef={suppressRef} onTap={(rect) => pick(r, rect)} onLong={allowMenu ? () => openMenu(r, false) : undefined} />
        ))}
      </div>
    );

  const giphyRefs: StickerRef[] = items.map((it) => {
    const url = giphySendUrl(it);
    return { id: stickerId(url), url, kind: tab === "gifs" ? "gif" : "sticker", title: it.title, preview: giphyPreviewUrl(it) } as StickerRef & { preview: string };
  });

  const sheet = (
    <AnimatePresence>
      {open && (
        <motion.div key="tray" className="ig-tray-root" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="ig-tray-scrim" onClick={onClose} />
          <motion.div
            className="ig-tray"
            data-testid="sticker-panel"
            initial={{ y: "100%" }}
            animate={{ y: expanded ? 0 : collapsedY }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 40 }}
            drag="y"
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: collapsedY }}
            dragElastic={{ top: 0.05, bottom: 0.8 }}
            onDragEnd={(_, info) => {
              if (info.offset.y < -60 || info.velocity.y < -500) setExpanded(true);
              else if (info.offset.y > 110 || info.velocity.y > 600) {
                if (expanded && info.offset.y < 260) setExpanded(false);
                else onClose();
              }
            }}
          >
            <div className="ig-tray-head" onPointerDown={(e) => drag.start(e)}>
              <div className="ig-sheet-grab" />
              {replyingTo && <p className="ig-tray-reply">Replying to {replyingTo}</p>}
              <label className="ig-tray-search">
                <IconSearch size={17} />
                <input
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); if (tab === "recents" || tab === "mine") setTab("stickers"); }}
                  onFocus={() => setExpanded(true)}
                  placeholder="Search"
                  maxLength={50}
                  data-testid="sticker-search-input"
                />
              </label>
              <div className="ig-tray-tabs" role="tablist">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    className="ig-tray-tab"
                    data-on={tab === t.id ? "" : undefined}
                    onClick={() => { haptics.selection(); setTab(t.id); }}
                    data-testid={`sticker-tab-${t.id}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="ig-tray-scroll" ref={scrollRef} style={{ paddingBottom: expanded ? 24 : collapsedY + 24 }} data-testid="sticker-scroll">
              {tab === "recents" && grid(recents, "Stickers and GIFs you send show up here.", false)}
              {tab === "mine" && (
                <>
                  <div className="ig-tray-grid">
                    <button type="button" className="ig-tray-cell ig-tray-create" onClick={() => fileRef.current?.click()} disabled={busy} data-testid="sticker-upload-btn">
                      <IconPlus size={26} />
                      <span>{busy ? "Saving…" : "Create"}</span>
                    </button>
                    {mine.map((r) => (
                      <Cell key={r.id} r={r} suppressRef={suppressRef} onTap={(rect) => pick(r, rect)} onLong={() => openMenu(r, true)} />
                    ))}
                  </div>
                  <p className="ig-tray-hint">Long-press a sticker to save, unsave or delete it.</p>
                </>
              )}
              {giphyKind && (
                limitUntil ? (
                  <p className="ig-tray-empty" data-testid="giphy-rate-limit">GIPHY needs a short breather. Try again at {new Date(limitUntil).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>
                ) : loading && items.length === 0 ? (
                  <div className="ig-tray-grid">{Array.from({ length: 12 }, (_, i) => <span key={i} className="ig-tray-skel" />)}</div>
                ) : error ? (
                  <p className="ig-tray-empty">{error}</p>
                ) : (
                  <>
                    <div className="ig-tray-grid" data-gifs={tab === "gifs" ? "" : undefined} data-testid={`giphy-grid-${tab}`}>
                      {giphyRefs.map((r) => (
                        <Cell
                          key={r.id}
                          r={{ ...r, url: (r as StickerRef & { preview: string }).preview }}
                          suppressRef={suppressRef}
                          onTap={(rect) => pick({ id: r.id, url: r.url, kind: r.kind, title: r.title }, rect)}
                          onLong={() => openMenu({ id: r.id, url: r.url, kind: r.kind, title: r.title }, false)}
                        />
                      ))}
                    </div>
                    <div ref={sentinelRef} style={{ height: 1 }} />
                    {!items.length && !loading && <p className="ig-tray-empty">No results</p>}
                    <p className="ig-tray-hint">Powered by GIPHY</p>
                  </>
                )
              )}
            </div>

            <AnimatePresence>
              {menu && (
                <motion.div key="menu" className="ig-tray-menu-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenu(null)}>
                  <motion.div
                    className="ig-tray-menu"
                    initial={{ y: 40, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 40, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 480, damping: 34 }}
                    onClick={(e) => e.stopPropagation()}
                    data-testid="sticker-cell-menu"
                  >
                    <img src={resolveMediaUrl(menu.ref.url) || menu.ref.url} alt="" onError={(e) => giphyImgFallback(e.currentTarget)} />
                    <button
                      type="button"
                      onClick={() => {
                        const r = menu.ref;
                        const saved = menu.mine || favIds.has(r.id) || favPaths.has(mediaPathKey(r.url));
                        setMenu(null);
                        if (saved) void unsave(r);
                        else void saveSticker(r);
                      }}
                      data-testid={menu.mine || favIds.has(menu.ref.id) || favPaths.has(mediaPathKey(menu.ref.url)) ? "cell-menu-unsave" : "cell-menu-save"}
                    >
                      {menu.mine || favIds.has(menu.ref.id) || favPaths.has(mediaPathKey(menu.ref.url)) ? "Unsave" : "Save to My Stickers"}
                    </button>
                    {menu.custom && (
                      <button type="button" data-danger="" onClick={() => {
                        const r = menu.ref;
                        const path = mediaPathKey(r.url);
                        const target = (path && customPaths.get(path)) || r;
                        setMenu(null);
                        setCustoms((p) => p.filter((c) => c.id !== target.id && mediaPathKey(c.url) !== path));
                        void deleteCustomSticker(target.url);
                      }} data-testid="cell-menu-delete">
                        Delete sticker
                      </button>
                    )}
                    <button type="button" onClick={() => setMenu(null)} data-testid="cell-menu-cancel">Cancel</button>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const vw = typeof window !== "undefined" ? window.innerWidth : 390;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;

  return (
    <>
      {createPortal(sheet, document.body)}
      {fly &&
        createPortal(
          <motion.img
            key={fly.key}
            src={fly.src}
            alt=""
            className="ig-fly"
            style={{ left: fly.rect.left, top: fly.rect.top, width: fly.rect.width, height: fly.rect.height }}
            initial={{ x: 0, y: 0, scale: 0.85, opacity: 1 }}
            animate={{ x: Math.min(vw, 480) * 0.5 + (vw - Math.min(vw, 480)) / 2 + 60 - fly.rect.left - fly.rect.width / 2, y: vh - 190 - fly.rect.top, scale: [0.85, 1.25, 1], opacity: [1, 1, 0] }}
            transition={{ duration: 0.5, ease: [0.3, 1.3, 0.5, 1] }}
            onAnimationComplete={() => setFly(null)}
          />,
          document.body,
        )}
      {createPortal(
        <input
          ref={fileRef}
          type="file"
          accept="image/*,.heic,.heif"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setEditorFile(f); }}
          style={{ position: "fixed", left: -9999, width: 1, height: 1, opacity: 0 }}
          tabIndex={-1}
          aria-hidden
          data-testid="sticker-file-input"
        />,
        document.body,
      )}
      {editorFile && (
        <Suspense fallback={null}>
          <StickerEditor
            file={editorFile}
            dark
            onClose={() => setEditorFile(null)}
            onSave={async (out) => {
              const ref = await upload(out);
              if (!ref) return false;
              const path = mediaPathKey(ref.url);
              forgetLocal(ref.id, path);
              setFavorites((p) => (p.some((f) => f.id === ref.id) ? p : [ref, ...p]));
              await unhideSticker(ref.id, path);
              await addFavorite(ref);
              setEditorFile(null);
              setTab("mine");
              return true;
            }}
            onSend={async (out) => {
              const ref = await upload(out);
              if (!ref) return false;
              setEditorFile(null);
              pushRecent(ref);
              onSend(ref.url, "sticker");
              onClose();
              return true;
            }}
          />
        </Suspense>
      )}
    </>
  );
}
