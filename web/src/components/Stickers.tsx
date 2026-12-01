import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ApiError } from "../api";
import { placeSticker, sessionStickers, stickerBook, stickerPicture, type BuildGoal, type HandOverReply, type LessonStickersReply, type Sticker, type StickerPiles, type StickerPlace } from "../stickerApi";
import { goalProgress } from "../../shared/rewards";
import { BuildPicture } from "./BuildPicture";
import { Mochi } from "./Mascots";
import { BuildCard } from "./Rewards";
import { RubyText } from "./Ruby";
import { BuildGlyph, JarGlyph, StarGlyph } from "./StickerGlyphs";
import { useWordPlayer } from "./useWordPlayer";

export { BuildGlyph, JarGlyph, StarGlyph };

/* Kids stickers (docs/DATA.md §Stickers and the grown-up PIN): the pieces
 * the word game's end, the Go tab after a kids session and the sticker book
 * share. A sticker is the picture of a word the child just practised, with
 * the word under it (or a plain star when no picture was ready). After a
 * lesson the child puts each new sticker on the big build or in the treat
 * jar: tap a sticker, then a target, or drag it there. Two big targets,
 * icons and counts only (no reading needed beyond the word itself), large
 * touch areas, and prefers-reduced-motion switches the pops off (index.css).
 * With a build goal set up (ld-j09.3), the build target and the card after
 * placing show its picture filling in (BuildPicture, Rewards.tsx BuildCard).
 * Nothing here mentions scores, mistakes or streaks. */

const errText = (e: unknown) => (e instanceof ApiError ? e.message : String((e as Error)?.message || e));

/** A sticker's picture as a blob URL (the fetch carries the page's
 *  headers), or null while loading, when it has none, or if it won't load. */
function useStickerImage(s: Sticker): string | null {
  const key = s.picture ? `${s.id}/${s.picture}` : null;
  const [shown, setShown] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    let made: string | null = null;
    stickerPicture(s.id, s.picture!, ctrl.signal).then(
      (b) => {
        if (ctrl.signal.aborted) return;
        made = URL.createObjectURL(b);
        setShown({ key, url: made });
      },
      () => {
        /* a picture that won't load shows as the star */
      },
    );
    return () => {
      ctrl.abort();
      if (made) URL.revokeObjectURL(made);
    };
    // The key is the sticker and its picture: nothing else changes the fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return shown && shown.key === key ? shown.url : null;
}

const TILT = ["-rotate-2", "rotate-1", "rotate-2", "-rotate-1"];
const tilt = (id: string) => TILT[id.charCodeAt(0) % TILT.length];

/** One sticker: a white-edged picture, a little tilted, with its word. */
export function StickerFace({ sticker, size = "md" }: { sticker: Sticker; size?: "sm" | "md" | "lg" }) {
  const url = useStickerImage(sticker);
  const box = size === "lg" ? "size-28 sm:size-32" : size === "sm" ? "size-16" : "size-24";
  return (
    <span className={`flex flex-col items-center gap-1 ${tilt(sticker.id)}`}>
      <span className={`grid ${box} place-items-center overflow-hidden rounded-2xl border-4 border-white bg-panel shadow-md ring-1 ring-line`}>
        {url ? <img src={url} alt="" className="size-full object-cover" draggable={false} /> : <StarGlyph className="size-3/4" />}
      </span>
      {sticker.word && (
        <span className={`max-w-28 text-center leading-tight font-semibold text-fg ${size === "sm" ? "text-sm" : "text-base"}`} lang={sticker.lang || undefined}>
          <RubyText text={sticker.word} locale={sticker.lang} reading={sticker.reading} />
        </span>
      )}
    </span>
  );
}

const PLACE_LABEL: Record<StickerPlace, string> = { build: "Put it on the big build", jar: "Put it in the treat jar" };

/**
 * The new stickers of a lesson, to be placed: tap one (the first is picked
 * already), then the big build or the treat jar; or drag it onto one. Each
 * is placed once (the server's rule; moving it later is a grown-up's). When
 * all are placed, Mochi cheers.
 */
export function PlaceStickers({
  stickers, piles: initial, goal: initialGoal = null, onPlaced, onHandedOver,
}: { stickers: Sticker[]; piles?: StickerPiles; goal?: BuildGoal | null; onPlaced?: (s: Sticker, piles: StickerPiles, goal: BuildGoal | null) => void; onHandedOver?: (r: HandOverReply) => void }) {
  const [left, setLeft] = useState(() => stickers.filter((s) => s.pile === "waiting"));
  const [picked, setPicked] = useState<string | null>(() => stickers.find((s) => s.pile === "waiting")?.id ?? null);
  const [piles, setPiles] = useState<StickerPiles | null>(initial ?? null);
  // The build's goal, and its count before the latest placing on it, so
  // the piece that sticker added pops into the picture.
  const [goal, setGoal] = useState<BuildGoal | null>(initialGoal);
  const [buildFrom, setBuildFrom] = useState<number | undefined>(undefined);
  const [landed, setLanded] = useState<{ pile: StickerPlace; n: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number } | null>(null);
  const hear = useWordPlayer();
  const all = stickers.length;

  async function place(id: string, where: StickerPlace) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await placeSticker(id, where);
      if (where === "build") setBuildFrom(piles?.build);
      setPiles(r.piles);
      const g = r.goal === undefined ? goal : r.goal;
      setGoal(g);
      setLanded((l) => ({ pile: where, n: (l?.n ?? 0) + 1 }));
      const rest = left.filter((s) => s.id !== id);
      setLeft(rest);
      setPicked(rest[0]?.id ?? null);
      onPlaced?.(r.sticker, r.piles, g);
    } catch (e) {
      // Placed already (another tab), or gone: take it off the tray quietly.
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
        const rest = left.filter((s) => s.id !== id);
        setLeft(rest);
        setPicked(rest[0]?.id ?? null);
      } else setNote(errText(e));
    } finally {
      setBusy(false);
    }
  }

  // Drag: the sticker follows the finger; let go over a target to place it
  // there. A short press without moving is a tap (pick it, and hear it).
  function down(e: ReactPointerEvent<HTMLButtonElement>, s: Sticker) {
    if (busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: s.id, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
  }
  function move(e: ReactPointerEvent<HTMLButtonElement>) {
    if (drag) setDrag({ ...drag, dx: e.clientX - drag.x, dy: e.clientY - drag.y });
  }
  function up(e: ReactPointerEvent<HTMLButtonElement>, s: Sticker) {
    const d = drag;
    setDrag(null);
    if (!d) return;
    if (Math.hypot(d.dx, d.dy) < 12) {
      setPicked(s.id);
      hear(s);
      return;
    }
    // What is under the finger, the dragged sticker itself left out.
    const el = e.currentTarget;
    el.style.pointerEvents = "none";
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-pile]");
    el.style.pointerEvents = "";
    const pile = under?.dataset.pile;
    if (pile === "build" || pile === "jar") void place(s.id, pile);
  }

  if (!left.length) {
    return (
      <div className="flex flex-col items-center gap-3 py-2" data-testid="stickers-placed">
        <div className="ld-cheer">
          <Mochi mood="happy" size={96} title="All placed!" />
        </div>
        {piles && goal ? (
          <>
            <BuildCard
              goal={goal}
              onBuild={piles.build}
              from={buildFrom}
              compact
              onHandedOver={(r) => {
                setGoal(r.goal);
                setPiles(r.piles);
                onHandedOver?.(r);
              }}
              // The build changed elsewhere: show it as it is now. A failed
              // read keeps the build as it was (a hand-over from it is
              // refused again and reads again), never hides it.
              onStale={() =>
                void stickerBook().then(
                  (b) => {
                    setGoal(b.goal);
                    setPiles(b.piles);
                  },
                  (e) => console.warn("stickers: the book couldn't be read again:", errText(e)),
                )
              }
            />
            <JarCount n={piles.jar} landed={landed?.pile === "jar" ? landed.n : 0} />
          </>
        ) : (
          piles && <Piles piles={piles} landed={landed} />
        )}
        <p className="sr-only" role="status">
          {all === 1 ? "Your sticker is placed." : "All your stickers are placed."}
        </p>
      </div>
    );
  }

  const current = left.find((s) => s.id === picked) ?? left[0];
  return (
    <div className="flex flex-col items-center gap-4" data-testid="stickers-place">
      <div className="flex items-center gap-2 text-2xl font-semibold text-fg" aria-label={left.length === 1 ? "A new sticker" : `${left.length} new stickers`}>
        <StarGlyph className="size-8" />
        <span aria-hidden="true">{left.length}</span>
      </div>
      <div className="flex max-w-full flex-wrap justify-center gap-4 px-2">
        {left.map((s) => {
          const dragging = drag?.id === s.id;
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={current.id === s.id}
              aria-label={s.word ? `Sticker: ${s.word}` : "A star sticker"}
              data-testid="sticker-new"
              onPointerDown={(e) => down(e, s)}
              onPointerMove={move}
              onPointerUp={(e) => up(e, s)}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setPicked(s.id);
                  hear(s);
                }
              }}
              style={dragging ? { transform: `translate(${drag!.dx}px, ${drag!.dy}px) scale(1.08)`, zIndex: 30, touchAction: "none" } : { touchAction: "none" }}
              className={`relative min-h-11 rounded-3xl p-2 focus-visible:outline-4 focus-visible:outline-accent ${current.id === s.id ? "bg-accent-soft ring-4 ring-kiai" : ""} ${dragging ? "" : "transition-transform motion-safe:active:scale-95"}`}
            >
              <StickerFace sticker={s} size="lg" />
            </button>
          );
        })}
      </div>
      <div className="grid w-full max-w-md grid-cols-2 gap-3 px-2">
        {(["build", "jar"] as const).map((pile) => (
          <button
            key={pile}
            type="button"
            data-pile={pile}
            data-testid={`sticker-target-${pile}`}
            aria-label={PLACE_LABEL[pile]}
            title={PLACE_LABEL[pile]}
            disabled={busy}
            onClick={() => void place(current.id, pile)}
            className="flex min-h-36 flex-col items-center justify-center gap-1 rounded-3xl border-4 border-dashed border-line-strong bg-panel p-3 text-fg shadow-sm transition hover:border-accent hover:bg-accent-soft focus-visible:outline-4 focus-visible:outline-accent disabled:opacity-60 motion-safe:active:scale-95"
          >
            {pile === "build" && goal && piles ? (
              <BuildPicture kind={goal.kind} pieces={goal.pieces} have={goalProgress(piles.build, goal.pieces).have} from={buildFrom} className="h-20 w-full" />
            ) : pile === "build" ? (
              <BuildGlyph className="size-20" />
            ) : (
              <JarGlyph className="size-20" />
            )}
            {piles && (
              <span key={landed?.pile === pile ? landed.n : 0} className={`text-2xl font-bold ${landed?.pile === pile ? "ld-pop" : ""}`} aria-hidden="true">
                {pile === "build" && goal ? `${goalProgress(piles.build, goal.pieces).have}/${goal.pieces}` : piles[pile]}
              </span>
            )}
          </button>
        ))}
      </div>
      {goal && piles && goalProgress(piles.build, goal.pieces).complete && (
        <p className="ld-pop text-center text-lg font-semibold text-fg" data-testid="build-ready-inline">
          Your {goal.name} is ready! Show a grown-up.
        </p>
      )}
      {note && <p className="max-w-md text-center text-sm text-fg-3">For grown-ups: {note}</p>}
    </div>
  );
}

/** The treat jar and its count alone (beside the build's own card). */
export function JarCount({ n, landed = 0 }: { n: number; landed?: number }) {
  return (
    <div className="flex items-center gap-2" role="img" aria-label={`The treat jar: ${n}`} data-testid="jar-count">
      <JarGlyph className="size-12" />
      <span key={landed} className={`text-2xl font-bold text-fg ${landed ? "ld-pop" : ""}`} aria-hidden="true" data-testid="pile-jar">
        {n}
      </span>
    </div>
  );
}

/** The two piles with their counts, while the build has no goal (a grown-up
 *  sets one up; then the build's own card, BuildCard, stands for it). */
export function Piles({ piles, landed }: { piles: StickerPiles; landed?: { pile: StickerPlace; n: number } | null }) {
  return (
    <div className="flex items-end justify-center gap-8" data-testid="sticker-piles">
      {(["build", "jar"] as const).map((pile) => (
        <div key={pile} className="flex flex-col items-center gap-1" aria-label={`${pile === "build" ? "The big build" : "The treat jar"}: ${piles[pile]}`} role="img">
          {pile === "build" ? <BuildGlyph className="size-16" /> : <JarGlyph className="size-16" />}
          <span key={landed?.pile === pile ? landed.n : 0} className={`text-2xl font-bold text-fg ${landed?.pile === pile ? "ld-pop" : ""}`} aria-hidden="true" data-testid={`pile-${pile}`}>
            {piles[pile]}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Past today's earning lessons: kind, with no countdown and no guilt. */
export function StickersCollected() {
  return (
    <div className="flex max-w-sm flex-col items-center gap-2 rounded-3xl bg-accent-soft px-5 py-4 text-center" data-testid="stickers-collected">
      <div className="flex gap-1" aria-hidden="true">
        <StarGlyph className="size-9" />
        <StarGlyph className="size-9" />
        <StarGlyph className="size-9" />
      </div>
      <p className="text-lg font-semibold text-fg">You found all of today's stickers!</p>
      <p className="text-base text-fg-2">Keep playing as long as you like.</p>
    </div>
  );
}

/** A lesson's stickers once known: to place, or today's are collected. */
export function LessonStickers({ reply }: { reply: LessonStickersReply }) {
  if (reply.capped) return <StickersCollected />;
  if (!reply.stickers.length) return null;
  return <PlaceStickers stickers={reply.stickers} piles={reply.piles} goal={reply.goal ?? null} />;
}

const POLL_MS = 1000;
const POLL_FOR_MS = 20_000;

/**
 * A kids session's stickers on the Go tab, just after End: the server counts
 * them a moment after the end, so this asks until they are there (a few
 * seconds at most), then shows them to place. Nothing at all for a session
 * that earns none (the child said too little), and nothing if asking fails:
 * the sticker book has them waiting either way.
 */
export function SessionStickers({ conversationId }: { conversationId: string }) {
  const [reply, setReply] = useState<LessonStickersReply | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    const began = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () =>
      sessionStickers(conversationId, ctrl.signal).then(
        (r) => {
          if (ctrl.signal.aborted) return;
          if (r.pending && Date.now() - began < POLL_FOR_MS) timer = setTimeout(ask, POLL_MS);
          else setReply(r);
        },
        () => {
          if (!ctrl.signal.aborted && Date.now() - began < POLL_FOR_MS) timer = setTimeout(ask, POLL_MS * 3);
        },
      );
    void ask();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [conversationId]);
  if (!reply || reply.pending || reply.none) return null;
  if (!reply.capped && !reply.stickers.length) return null;
  return (
    <section className="flex flex-col items-center gap-3 rounded-lg border border-line bg-panel p-4" aria-label="Your stickers" data-testid="session-stickers">
      <LessonStickers reply={reply} />
    </section>
  );
}

