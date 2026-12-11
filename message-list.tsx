// Virtualised message list: only rows on screen are mounted, so scrolling
// stays smooth with thousands of messages. Older pages load on scroll-up and
// are prepended without moving what you are looking at.
import { forwardRef, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Virtuoso, type VirtuosoHandle } from "react-virtuoso";
import type { ChatMessage, Sender } from "@/site/lib/cloud-chat.ts";
import MessageRow, { Avatar, type GroupPos, type RowHandlers } from "./message-row.tsx";
import { shouldAnimate } from "./anim.ts";
import { fmtSeparator, firstName } from "./util.ts";

import { computeFirstIndex, INITIAL_FIRST_INDEX } from "./scroll-anchor.ts";

const SEPARATOR_GAP = 30 * 60 * 1000;
const STICK_PX = 72;
const OLDER_SCROLL_TOP = 480;

interface Props {
  messages: ChatMessage[];
  me: Sender;
  other: Sender;
  hasMoreOlder: boolean;
  loadingOlder: boolean;
  loadOlder: () => Promise<number>;
  detached: boolean;
  loadNewer: () => Promise<number>;
  term: string;
  currentHitId: string | null;
  flashId: string | null;
  liftedId: string | null;
  uploading: Set<string>;
  progress: Record<string, { done: number; total: number }>;
  compressing: { id: string; pct: number } | null;
  otherTyping: boolean;
  handlers: RowHandlers;
  listRef: MutableRefObject<VirtuosoHandle | null>;
  /** True while the viewport is pinned to the newest row. Owned by the chat screen. */
  stickRef: MutableRefObject<boolean>;
  onAtBottom: (v: boolean) => void;
}

function Typing({ other }: { other: Sender }) {
  return (
    <div className="ig-row" data-side="in" data-pos="single" data-testid="typing-indicator">
      <div className="ig-line">
        <span className="ig-avatar-slot"><Avatar who={other} /></span>
        <div className="ig-typing"><i /><i /><i /></div>
      </div>
    </div>
  );
}

interface ListCtx {
  loadingOlder: boolean;
  otherTyping: boolean;
  other: Sender;
  stickRef: MutableRefObject<boolean>;
  onAtBottom: (v: boolean) => void;
  gestureRef: MutableRefObject<number>;
  scrollerRef: MutableRefObject<HTMLDivElement | null>;
}

const Scroller = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { context?: ListCtx }>(function Scroller(props, ref) {
  const { context, className, ...rest } = props;
  const domProps = rest as typeof rest & { ref?: unknown };
  delete domProps.ref;

  const localRef = useRef<HTMLDivElement | null>(null);
  const forwardedRef = useRef(ref);
  forwardedRef.current = ref;
  const ctxRef = useRef(context);
  ctxRef.current = context;

  const setNode = useCallback((node: HTMLDivElement | null) => {
    localRef.current = node;
    const ctx = ctxRef.current;
    if (ctx) ctx.scrollerRef.current = node;
    const forwarded = forwardedRef.current;
    if (typeof forwarded === "function") forwarded(node);
    else if (forwarded) forwarded.current = node;
  }, []);

  useEffect(() => {
    const el = localRef.current;
    if (!el) return;

    const MAX = 86;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let mode: "undecided" | "time" | "ignore" = "undecided";
    let settleFrame = 0;
    let gestureUntil = 0;
    let programmatic = false;
    let lastScrollHeight = el.scrollHeight;
    let lastScrollTop = el.scrollTop;

    const noteGesture = (ms: number) => {
      const until = Date.now() + ms;
      if (until > gestureUntil) gestureUntil = until;
      const g = ctxRef.current?.gestureRef;
      if (g && until > g.current) g.current = until;
    };

    const publishStuck = (stuck: boolean) => {
      const stick = ctxRef.current?.stickRef;
      if (!stick || stick.current === stuck) return;
      stick.current = stuck;
      ctxRef.current?.onAtBottom(stuck);
    };

    const arm = () => {
      if (settleFrame) cancelAnimationFrame(settleFrame);
      el.style.setProperty("--time-ms", "0s");
    };
    const paint = (dx: number) => {
      const shift = Math.max(-MAX, Math.min(0, dx));
      const seen = Math.min(1, Math.abs(shift) / 42);
      el.style.setProperty("--time-x", `${shift}px`);
      el.style.setProperty("--time-o", seen.toFixed(3));
    };
    const settle = () => {
      el.style.setProperty("--time-ms", "0.32s");
      settleFrame = requestAnimationFrame(() => {
        settleFrame = 0;
        el.style.setProperty("--time-x", "0px");
        el.style.setProperty("--time-o", "0");
      });
    };
    const down = (x: number, y: number) => {
      startX = x;
      startY = y;
      tracking = true;
      mode = "undecided";
      arm();
    };
    const move = (x: number, y: number, ev?: Event) => {
      if (!tracking) return;
      const dx = x - startX;
      const dy = y - startY;
      if (mode === "undecided") {
        if (Math.hypot(dx, dy) < 10) return;
        const horizontal = Math.abs(dx) > Math.abs(dy) * 1.25;
        // Drag left: messages follow the finger and the send time
        // appears on the right, same as Instagram. Drag right stays reply.
        if (dx < -10 && horizontal) mode = "time";
        else mode = "ignore";
      }
      if (mode !== "time") return;
      if (ev?.cancelable) ev.preventDefault();
      paint(dx);
    };
    const up = () => {
      if (mode === "time") settle();
      tracking = false;
      mode = "undecided";
    };

    const onTouchStart = (e: TouchEvent) => {
      noteGesture(1200);
      if (e.touches.length !== 1) return;
      down(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      noteGesture(1200);
      if (!tracking || e.touches.length !== 1) return;
      move(e.touches[0].clientX, e.touches[0].clientY, e);
    };
    const onPointerDown = (e: PointerEvent) => {
      noteGesture(1200);
      if (e.pointerType === "touch" || e.button !== 0) return;
      down(e.clientX, e.clientY);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!tracking || e.pointerType === "touch") return;
      move(e.clientX, e.clientY, e);
    };
    const onWheel = () => noteGesture(1200);

    const onScroll = () => {
      if (programmatic) {
        programmatic = false;
        lastScrollHeight = el.scrollHeight;
        lastScrollTop = el.scrollTop;
        return;
      }
      const sh = el.scrollHeight;
      const st = el.scrollTop;
      const heightChanged = sh !== lastScrollHeight;
      const topChanged = Math.abs(st - lastScrollTop) > 0.5;
      if (topChanged && !heightChanged) noteGesture(180);
      const gesturing = Date.now() < gestureUntil;
      const fromBottom = sh - st - el.clientHeight;
      const stick = ctxRef.current?.stickRef;
      if (stick && (gesturing || (topChanged && !heightChanged))) {
        publishStuck(fromBottom <= STICK_PX);
      } else if (stick?.current && !gesturing && heightChanged && fromBottom > STICK_PX) {
        const nextTop = Math.max(0, sh - el.clientHeight);
        if (Math.abs(el.scrollTop - nextTop) > 0.5) {
          programmatic = true;
          el.scrollTop = nextTop;
          if (programmatic) programmatic = false;
        }
      }
      lastScrollHeight = el.scrollHeight;
      lastScrollTop = el.scrollTop;
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", up);
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", up);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  return (
    <div
      {...domProps}
      ref={setNode}
      className={className ? `ig-scroller ${className}` : "ig-scroller"}
      data-testid="chat-scroller"
    />
  );
});

const ListHead = ({ context }: { context?: ListCtx }) => (
  <div className="ig-list-head">{context?.loadingOlder && <span className="ig-spin" data-testid="loading-older" />}</div>
);
const ListFoot = ({ context }: { context?: ListCtx }) => (
  <div className="ig-list-foot">{context?.otherTyping && <Typing other={context.other} />}</div>
);
const COMPONENTS = { Scroller, Header: ListHead, Footer: ListFoot };

function MessageList(p: Props) {
  const { messages, me, other } = p;
  const firstIdx = useRef(INITIAL_FIRST_INDEX);
  const prevIds = useRef<string[]>([]);
  const gestureRef = useRef(0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const opened = useRef(false);
  const tailId = messages.length ? messages[messages.length - 1].id : "";
  const prevTail = useRef(tailId);
  // Read before Virtuoso's layout effect. An append can move scrollTop before
  // this component's effect runs; this is the position the user actually left.
  const anchoredTop = scrollerRef.current ? scrollerRef.current.scrollTop : null;

  const firstItemIndex = useMemo(() => {
    const nextIds = messages.map((m) => m.id);
    const next = computeFirstIndex(firstIdx.current, prevIds.current, nextIds);
    firstIdx.current = next;
    prevIds.current = nextIds;
    return next;
  }, [messages]);

  useLayoutEffect(() => {
    if (!opened.current) {
      opened.current = true;
      prevTail.current = tailId;
      return;
    }
    const previousTail = prevTail.current;
    const tailChanged = previousTail !== tailId;
    const stillThere = previousTail !== "" && messages.some((m) => m.id === previousTail);
    prevTail.current = tailId;
    if (!tailChanged) return;
    if (p.stickRef.current && !p.detached) {
      if (Date.now() < gestureRef.current) return;
      p.listRef.current?.scrollToIndex({ index: "LAST", align: "end", behavior: "auto" });
      return;
    }
    // Real append while reading history — not a search-window swap, not a prepend.
    if (!stillThere || p.stickRef.current || p.detached || anchoredTop == null) return;
    const target = anchoredTop;
    requestAnimationFrame(() => {
      const node = scrollerRef.current;
      if (!node || p.stickRef.current) return;
      if (Math.abs(node.scrollTop - target) > 2) node.scrollTop = target;
    });
  }, [messages, tailId, anchoredTop, p.detached, p.listRef, p.stickRef]);

  const ids = useMemo(() => new Set(messages.map((m) => m.id)), [messages]);

  // `i` can briefly fall outside the array while a freshly prepended page and
  // the new firstItemIndex land in different renders — never read blind.
  const sep = (i: number) => {
    const cur = messages[i];
    const prev = messages[i - 1];
    if (!cur) return false;
    return !prev || cur.timestamp - prev.timestamp > SEPARATOR_GAP;
  };
  const joins = (a: ChatMessage | undefined, b: ChatMessage | undefined, bIdx: number) =>
    !!a && !!b && a.sender === b.sender && !sep(bIdx) && !b.replySnapshot;

  const itemContent = (index: number, m: ChatMessage) => {
    const i = index - firstItemIndex;
    const mine = m.sender === me;
    const withPrev = joins(messages[i - 1], m, i);
    const withNext = joins(m, messages[i + 1], i + 1);
    const pos: GroupPos = withPrev && withNext ? "middle" : withPrev ? "last" : withNext ? "first" : "single";
    let label: string | null = null;
    if (m.replySnapshot) {
      const toMe = m.replySnapshot.sender === me;
      label = mine ? (toMe ? "You replied to yourself" : "You replied") : toMe ? `${firstName(other)} replied to you` : `${firstName(other)} replied`;
    }
    return (
      <MessageRow
        msg={m}
        mine={mine}
        pos={pos}
        timeLabel={sep(i) ? fmtSeparator(m.timestamp) : null}
        showAvatar={!mine && (pos === "last" || pos === "single")}
        other={other}
        label={label}
        quoteMissing={!!m.replyToId && !ids.has(m.replyToId) && !p.hasMoreOlder}
        term={p.term}
        current={p.currentHitId === m.id}
        flash={p.flashId === m.id}
        hidden={p.liftedId === m.id}
        uploading={p.uploading.has(m.id)}
        progress={p.progress[m.id] ?? null}
        compressPct={p.compressing?.id === m.id ? p.compressing.pct : null}
        animate={shouldAnimate(m.id, m.timestamp)}
        handlers={p.handlers}
      />
    );
  };

  return (
    <Virtuoso
      ref={p.listRef}
      className="ig-virtuoso"
      data={messages}
      firstItemIndex={firstItemIndex}
      initialTopMostItemIndex={{ index: Math.max(0, messages.length - 1), align: "end" }}
      computeItemKey={(_, m) => m.id}
      itemContent={itemContent}
      alignToBottom
      followOutput={false}
      defaultItemHeight={72}
      skipAnimationFrameInResizeObserver
      startReached={() => {
        const node = scrollerRef.current;
        if (node && node.scrollHeight > node.clientHeight && node.scrollTop > OLDER_SCROLL_TOP) return;
        void p.loadOlder();
      }}
      endReached={() => { if (p.detached) void p.loadNewer(); }}
      increaseViewportBy={{ top: 700, bottom: 300 }}
      context={{
        loadingOlder: p.loadingOlder,
        otherTyping: p.otherTyping,
        other,
        stickRef: p.stickRef,
        onAtBottom: p.onAtBottom,
        gestureRef,
        scrollerRef,
      }}
      components={COMPONENTS}
    />
  );
}

export default memo(MessageList);
