import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiError } from "../api";
import {
  addPrize, editPrize, grownUpRewards, handOverGoal, handOverPrize, removeGoal, removePrize, setGoal,
  type BuildGoal, type GrownUpPrize, type GrownUpRewardsReply, type HandOverReply, type Prize, type PrizeRequest, type StickerPiles,
} from "../stickerApi";
import { BuildPicture } from "./BuildPicture";
import { Mochi } from "./Mascots";
import { StarGlyph } from "./StickerGlyphs";
import { Button, Card, inputClass } from "./ui";
import {
  BUILD_KINDS, GOAL_NAME_MAX, GOAL_NOTE_MAX, GOAL_PIECES_MAX, GOAL_PIECES_MIN, PRIZE_COST_MAX, PRIZE_COST_MIN, PRIZE_ICONS, PRIZE_NAME_MAX, PRIZE_SHELF_MAX, PRIZE_SUGGESTIONS,
  goalProgress, prizeProgress, readWhole, type BuildKind, type PrizeIcon,
} from "../../shared/rewards";

/* The big build and the prize shelf (docs/DATA.md §The big build and the
 * prize shelf; ld-j09.3), on the sticker book and after a lesson.
 *
 * The child sees the build's goal fill in piece by piece (BuildPicture),
 * how many more stickers it needs, and, when it is complete, a celebration
 * and "Show a grown-up". The shelf shows each prize with a bar toward it
 * from the treat jar and "N more stickers"; one the jar can pay for has
 * "Ask a grown-up". Both hand-overs open the PIN pad: the grown-up types
 * the PIN there and the server checks it on that one request (no unlocked
 * state is left behind). No scores, no streaks, nothing to fail at.
 *
 * The grown-up corner's part (GrownUpRewards) sets up or changes the goal,
 * hands a finished build over, keeps the family's shelf (at most twelve,
 * the form's suggestions to tap), hands a prize over, and lists the
 * hand-overs. */

const errText = (e: unknown) => (e instanceof ApiError ? e.message : String((e as Error)?.message || e));
const pinTrouble = (e: unknown) => e instanceof ApiError && (e.code === "pin_wrong" || e.code === "pin_locked" || e.code === "pin_needed");
/** A hand-over of something that changed or went since the screen showed it. */
const stale = (e: unknown) => e instanceof ApiError && (e.code === "reward_changed" || e.status === 404);
/** One id per hand-over sent (a resend of it replays, never pays twice). */
const newSubmitId = () => crypto.randomUUID();

const KIND_LABEL: Record<BuildKind, string> = { bricks: "Toy bricks", cars: "Toy cars", other: "A jar of pieces" };
const iconOf = (icon: string) => PRIZE_ICONS[icon as PrizeIcon] ?? PRIZE_ICONS.gift;

/* ---------------------------------- the PIN pad ---------------------------------- */

/**
 * A modal 4-digit pad for the grown-up, big keys a finger can hit. `onPin`
 * does the grown-up's request with the digits; a wrong PIN shows the
 * server's sentence and clears the dots. Escape or Cancel closes it.
 */
export function PinPad({ title, onPin, onClose }: { title: string; onPin: (pin: string) => Promise<void>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [digits, setDigits] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  async function press(k: string) {
    if (busy) return;
    if (k === "back") return setDigits((d) => d.slice(0, -1));
    const next = (digits + k).slice(0, 4);
    setDigits(next);
    if (next.length < 4) return;
    setBusy(true);
    setNote(null);
    try {
      await onPin(next);
    } catch (e) {
      setNote(errText(e));
      setDigits("");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (/^[0-9]$/.test(e.key)) void press(e.key);
        else if (e.key === "Backspace") void press("back");
      }}
      className="m-auto w-[min(20rem,calc(100vw-2rem))] rounded-3xl border border-line bg-panel p-5 text-fg shadow-xl backdrop:bg-black/40"
      aria-label={title}
      data-testid="pin-pad"
    >
      <div className="flex flex-col items-center gap-3">
        <p className="text-center text-base font-semibold">{title}</p>
        <p className="text-sm text-fg-3">Grown-up PIN</p>
        <div className="flex gap-3" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`size-4 rounded-full border-2 border-accent ${i < digits.length ? "bg-accent" : ""}`} />
          ))}
        </div>
        {/* The count as text, in the live region itself: a label on a live
            region is never read out when the dots change. */}
        <p className="text-sm text-fg-3" aria-live="polite" data-testid="pin-count">
          {busy ? "Checking…" : `${digits.length} of 4 digits`}
        </p>
        {note && (
          <p className="text-center text-sm text-err" role="alert">
            {note}
          </p>
        )}
        <div className="grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "back", "0"].map((k) => (
            // aria-disabled, not disabled, while the PIN is checked: a
            // disabled button drops the focus (to the page, behind the
            // modal); press() ignores keys while busy.
            <button
              key={k}
              type="button"
              aria-disabled={busy}
              onClick={() => void press(k)}
              aria-label={k === "back" ? "Delete a digit" : k}
              className="grid size-16 place-items-center rounded-2xl bg-raised text-2xl font-semibold text-fg shadow-[0_3px_0_var(--line-strong)] active:translate-y-[2px] aria-disabled:opacity-60"
              data-testid={`pin-key-${k}`}
            >
              {k === "back" ? "⌫" : k}
            </button>
          ))}
          <button type="button" onClick={onClose} className="grid size-16 place-items-center rounded-2xl text-sm font-medium text-fg-2 hover:bg-raised">
            Cancel
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Mochi cheering a hand-over: the child's moment. `mascot` false where a
 *  Mochi already cheers just above (after a lesson's placing). */
function Celebrate({ icon, text, onDone, mascot = true }: { icon: ReactNode; text: string; onDone: () => void; mascot?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl bg-kiai-soft p-5 text-center" role="status" data-testid="handed-over">
      <div className="ld-cheer flex items-end gap-2">
        {mascot && <Mochi mood="happy" size={80} />}
        <span className="ld-pop text-5xl" aria-hidden="true">
          {icon}
        </span>
      </div>
      <p className="text-xl font-semibold text-fg">{text}</p>
      <Button variant="primary" onClick={onDone}>
        Yay!
      </Button>
    </div>
  );
}

/* ---------------------------------- the big build -------------------------------- */

/**
 * The big build for the child: its picture, how far it is, and once it is
 * complete the celebration and "Show a grown-up" (the PIN pad, then the
 * hand-over). `from`: the build's count before the latest placing, so the
 * new pieces pop in.
 */
export function BuildCard({
  goal, onBuild, from, onHandedOver, onStale, compact = false,
}: { goal: BuildGoal; onBuild: number; from?: number; onHandedOver?: (r: HandOverReply) => void; onStale?: () => void; compact?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<HandOverReply | null>(null);
  const [changed, setChanged] = useState(false);
  const p = goalProgress(onBuild, goal.pieces);
  if (done) {
    return (
      <Celebrate
        icon={<BuildPicture kind={goal.kind} pieces={goal.pieces} have={goal.pieces} className="h-14 w-auto" />}
        text={`Hooray! ${goal.name}!`}
        onDone={() => onHandedOver?.(done)}
        mascot={!compact}
      />
    );
  }
  if (changed) {
    // A grown-up changed the build elsewhere: say so, and read the book
    // again (onStale) before anyone can hand over what wasn't seen.
    return (
      <div className="flex flex-col items-center gap-2 text-center" role="status" data-testid="build-changed">
        <p className="text-base text-fg">The build was changed. Have a look at it again.</p>
        <Button
          onClick={() => {
            setChanged(false);
            onStale?.();
          }}
        >
          OK
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2" data-testid="build-card">
      <p className="text-lg font-semibold text-fg">{goal.name}</p>
      <BuildPicture
        kind={goal.kind}
        pieces={goal.pieces}
        have={p.have}
        from={from}
        label={`${goal.name}: ${p.have} of ${goal.pieces} stickers`}
        className={compact ? "h-28 w-full max-w-56" : "h-40 w-full max-w-sm sm:h-52"}
      />
      {p.complete ? (
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="ld-pop text-xl font-bold text-fg" data-testid="build-ready">
            Your {goal.name} is ready! Show a grown-up.
          </p>
          {onHandedOver && (
            <Button variant="primary" className="min-h-11 text-base" onClick={() => setAsking(true)} data-testid="build-ask">
              Show a grown-up
            </Button>
          )}
        </div>
      ) : (
        <p className="flex items-center gap-1 text-base text-fg-2" data-testid="build-left">
          <StarGlyph className="size-5" />
          {p.left === 1 ? "1 more sticker" : `${p.left} more stickers`}
        </p>
      )}
      {asking && (
        <PinPad
          title={`${goal.name}: hand it over?`}
          onClose={() => setAsking(false)}
          onPin={async (pin) => {
            try {
              // The pieces this screen shows: changed since is refused.
              const r = await handOverGoal(pin, goal.id, goal.pieces);
              setAsking(false);
              setDone(r);
            } catch (e) {
              if (!stale(e)) throw e;
              setAsking(false);
              setChanged(true);
            }
          }}
        />
      )}
    </div>
  );
}

/* --------------------------------- the prize shelf -------------------------------- */

/** One prize on the child's shelf: its picture, a bar from the treat jar,
 *  and "N more stickers" or "Ask a grown-up". The pad's hand-over sends
 *  the price shown and one submit id for this opening of the pad (a wrong
 *  PIN and a retry are the same hand-over). */
function PrizeTile({ prize, jar, onHandedOver, onStale }: { prize: Prize; jar: number; onHandedOver: (r: HandOverReply) => void; onStale: () => void }) {
  const [asking, setAsking] = useState<string | null>(null);
  const p = prizeProgress(jar, prize.cost);
  return (
    <li className={`flex flex-col items-center gap-2 rounded-3xl border-2 p-3 text-center ${p.afford ? "border-kiai bg-kiai-soft" : "border-line bg-panel"}`} data-testid="prize">
      <span className="text-5xl leading-none" aria-hidden="true">
        {iconOf(prize.icon)}
      </span>
      <span className="text-base font-semibold text-fg">{prize.name}</span>
      <span
        className="h-3 w-full overflow-hidden rounded-full bg-raised ring-1 ring-line"
        role="progressbar"
        aria-label={`Treat jar toward ${prize.name}`}
        aria-valuemin={0}
        aria-valuemax={prize.cost}
        aria-valuenow={Math.min(jar, prize.cost)}
      >
        <span className="block h-full rounded-full bg-kiai transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.round(p.share * 100)}%` }} />
      </span>
      {p.afford ? (
        <Button variant="primary" className="min-h-11 w-full text-base" onClick={() => setAsking(newSubmitId())} data-testid="prize-ask">
          Ask a grown-up
        </Button>
      ) : (
        <span className="flex items-center gap-1 text-sm text-fg-2" data-testid="prize-left">
          <StarGlyph className="size-4" />
          {p.left === 1 ? "1 more sticker" : `${p.left} more stickers`}
        </span>
      )}
      {asking && (
        <PinPad
          title={`${prize.name}: hand it over?`}
          onClose={() => setAsking(null)}
          onPin={async (pin) => {
            try {
              const r = await handOverPrize(pin, prize.id, { cost: prize.cost, submitId: asking });
              setAsking(null);
              onHandedOver(r);
            } catch (e) {
              if (!stale(e)) throw e;
              setAsking(null);
              onStale();
            }
          }}
        />
      )}
    </li>
  );
}

/**
 * The child's prize shelf, cheapest first, toward each from the treat jar.
 * After a hand-over the whole shelf is the celebration until Yay!, and
 * `onHandedOver` reads the book again at once: no tile can be asked for
 * again from the jar as it was. A prize changed or gone since the shelf was
 * read says so and reads the book again too.
 */
/** How long "A prize was changed" stays on the shelf. */
const CHANGED_NOTICE_MS = 10_000;

export function PrizeShelf({ shelf, jar, onHandedOver }: { shelf: Prize[]; jar: number; onHandedOver: () => void }) {
  const [cheer, setCheer] = useState<Prize | null>(null);
  const [changed, setChanged] = useState(false);
  // The notice is for the moment the shelf was read again, not until the
  // next hand-over.
  useEffect(() => {
    if (!changed) return;
    const t = setTimeout(() => setChanged(false), CHANGED_NOTICE_MS);
    return () => clearTimeout(t);
  }, [changed]);
  if (!shelf.length && !cheer) return null;
  return (
    <section className="flex flex-col gap-3" aria-label="The prize shelf" data-testid="prize-shelf">
      <h3 className="flex items-center gap-2 text-xl font-semibold text-fg">
        <span aria-hidden="true">🎁</span> Prize shelf
      </h3>
      {cheer ? (
        <Celebrate icon={iconOf(cheer.icon)} text={`Hooray! ${cheer.name}!`} onDone={() => setCheer(null)} />
      ) : (
        <>
          {changed && (
            <p className="text-base text-fg" role="status" data-testid="shelf-changed">
              A prize was changed. Here is the shelf as it is now.
            </p>
          )}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {shelf.map((p) => (
              <PrizeTile
                key={p.id}
                prize={p}
                jar={jar}
                onHandedOver={() => {
                  setChanged(false);
                  setCheer(p);
                  onHandedOver();
                }}
                onStale={() => {
                  setChanged(true);
                  onHandedOver();
                }}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/* ------------------------------- the grown-up's side ------------------------------- */

/**
 * The grown-up corner's build goal, prize shelf and hand-overs. `pin` is
 * the PIN typed to open the corner, sent with each call; a wrong or locked
 * PIN closes the corner (`onLocked`). `onChanged` reloads the book.
 */
export function GrownUpRewards({ pin, piles, onChanged, onLocked }: { pin: string; piles: StickerPiles; onChanged: () => void; onLocked: () => void }) {
  const [data, setData] = useState<GrownUpRewardsReply | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      grownUpRewards(pin).then(setData, (e) => {
        if (pinTrouble(e)) onLocked();
        else setNote({ ok: false, text: errText(e) });
      }),
    [pin, onLocked],
  );
  useEffect(() => {
    void load();
  }, [load, piles]);

  // Every write keeps the corner busy until it has read itself again: a
  // second hand-over is only ever sent against the jar and shelf as they
  // are after the first. One that changed since it was shown (409
  // reward_changed, or gone) says so and shows it as it is now.
  async function run(fn: () => Promise<unknown>, done: Done) {
    setBusy(true);
    setNote(null);
    let locked = false;
    try {
      const out = await fn();
      setNote({ ok: true, text: typeof done === "function" ? done(out) : done });
      onChanged();
    } catch (e) {
      locked = pinTrouble(e);
      if (locked) onLocked();
      else setNote({ ok: false, text: stale(e) ? `${errText(e)} It is shown as it is now.` : errText(e) });
    } finally {
      if (!locked) await load();
      setBusy(false);
    }
  }

  if (!data) return <p className="text-fg-3">…</p>;
  return (
    <div className="flex flex-col gap-5" data-testid="grownup-rewards">
      {/* Keyed by the goal as stored: a save or a hand-over starts the form afresh. */}
      <GoalEditor key={data.goal ? `${data.goal.id}:${data.goal.name}:${data.goal.kind}:${data.goal.pieces}:${data.goal.note ?? ""}` : "none"} data={data} busy={busy} run={run} pin={pin} />
      <ShelfEditor data={data} busy={busy} run={run} pin={pin} />
      {note && (
        <p className={note.ok ? "text-accent" : "text-err"} role="status">
          {note.text}
        </p>
      )}
      <section className="flex flex-col gap-1">
        <h4 className="font-medium text-fg">Handed over</h4>
        {data.handOvers.length === 0 ? (
          <p className="text-fg-3">Nothing yet.</p>
        ) : (
          <ul className="flex flex-col gap-0.5 text-fg-2" data-testid="handover-history">
            {data.handOvers.map((h) => (
              <li key={h.id}>
                <span className="text-fg-3">{new Date(h.at).toLocaleDateString(undefined, { dateStyle: "medium" })}</span>{" "}
                <span aria-hidden="true">{h.kind === "prize" ? iconOf(h.icon) : "🧱"}</span> {h.name} ({h.cost} {h.cost === 1 ? "sticker" : "stickers"}
                {h.kind === "build" ? ", the big build" : ""})
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** What a done write says: fixed, or read from its reply. */
type Done = string | ((reply: unknown) => string);
type Run = (fn: () => Promise<unknown>, done: Done) => Promise<void>;

function GoalEditor({ data, busy, run, pin }: { data: GrownUpRewardsReply; busy: boolean; run: Run; pin: string }) {
  const g = data.goal;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(g?.name ?? "");
  const [kind, setKind] = useState<BuildKind>(g?.kind ?? "bricks");
  // The pieces as typed: checked on leaving the box and on save, never
  // clamped per keystroke (that turned 100 into 500 on the way).
  const [pieces, setPieces] = useState(String(g?.pieces ?? 30));
  const [piecesBad, setPiecesBad] = useState<string | null>(null);
  const [why, setWhy] = useState(g?.note ?? "");
  const save = (e: FormEvent) => {
    e.preventDefault();
    const n = readWhole(pieces, GOAL_PIECES_MIN, GOAL_PIECES_MAX);
    setPiecesBad(n.error ?? null);
    if (n.error !== undefined) return;
    void run(() => setGoal(pin, { name: name.trim(), kind, pieces: n.value, note: why.trim() || null }), g ? "Saved the build." : "The big build is set up.");
  };
  const form = (
    <form className="flex flex-col gap-2" onSubmit={save} data-testid="goal-form">
      <label className="flex flex-col gap-1">
        <span className="text-fg-3">What the child gets (no brand needed)</span>
        <input className={inputClass} maxLength={GOAL_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. the fire station set" data-testid="goal-name" />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <fieldset className="flex flex-col gap-1">
          <legend className="text-fg-3">Drawn as</legend>
          <div className="flex gap-2">
            {BUILD_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-xs ${kind === k ? "border-accent bg-accent-soft text-fg" : "border-line text-fg-2 hover:bg-raised"}`}
                data-testid={`goal-kind-${k}`}
              >
                <BuildPicture kind={k} pieces={12} have={8} className="h-10 w-16" />
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1">
          <span className="text-fg-3">Stickers to finish it</span>
          <input
            className={`${inputClass} w-24`}
            inputMode="numeric"
            value={pieces}
            onChange={(e) => {
              setPieces(e.target.value);
              if (piecesBad && !readWhole(e.target.value, GOAL_PIECES_MIN, GOAL_PIECES_MAX).error) setPiecesBad(null);
            }}
            onBlur={() => setPiecesBad(readWhole(pieces, GOAL_PIECES_MIN, GOAL_PIECES_MAX).error ?? null)}
            aria-invalid={piecesBad ? true : undefined}
            aria-describedby="goal-pieces-help"
            data-testid="goal-pieces"
          />
        </label>
      </div>
      <p id="goal-pieces-help" className={piecesBad ? "text-err" : "text-fg-3"} data-testid="goal-pieces-help">
        {piecesBad ?? `From ${GOAL_PIECES_MIN} to ${GOAL_PIECES_MAX} stickers.`}
      </p>
      <label className="flex flex-col gap-1">
        <span className="text-fg-3">A note for grown-ups (optional; the child never sees it)</span>
        <input className={inputClass} maxLength={GOAL_NOTE_MAX} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. hidden on the top shelf" data-testid="goal-note" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" type="submit" disabled={busy || !name.trim()} data-testid="goal-save">
          {g ? "Save" : "Set up the big build"}
        </Button>
        {g && (
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
  return (
    <section className="flex flex-col gap-2" data-testid="goal-editor">
      <h4 className="font-medium text-fg">The big build</h4>
      {!g ? (
        <>
          <p className="text-fg-2">Pick a real toy for the child to build toward, like a set of bricks or some toy cars. Each sticker put on the build adds a piece; when it is full, you hand the toy over. Stickers already on the build count.</p>
          {form}
        </>
      ) : editing ? (
        form
      ) : (
        <div className="flex flex-col gap-2 rounded-xl bg-raised p-3">
          <div className="flex items-center gap-3">
            <BuildPicture kind={g.kind} pieces={g.pieces} have={g.have} className="h-16 w-24 shrink-0" />
            <div className="flex flex-col">
              <span className="font-medium text-fg">{g.name}</span>
              <span className="text-fg-2" data-testid="goal-count">
                {g.have} of {g.pieces} stickers{g.extra ? `, and ${g.extra} more that will carry over to the next build` : ""}
              </span>
              {g.note && <span className="text-fg-3">{g.note}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={busy || !g.complete} onClick={() => void run(() => handOverGoal(pin, g.id, g.pieces), `Handed over: ${g.name}.`)} data-testid="goal-handover">
              {g.complete ? "Hand it over" : "Hand over (when finished)"}
            </Button>
            <Button disabled={busy} onClick={() => setEditing(true)} data-testid="goal-edit">
              Change
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => void run(() => removeGoal(pin, g.id), "The build goal is gone; its stickers stay on the build.")} data-testid="goal-remove">
              Remove
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function ShelfEditor({ data, busy, run, pin }: { data: GrownUpRewardsReply; busy: boolean; run: Run; pin: string }) {
  const [editing, setEditing] = useState<GrownUpPrize | "new" | null>(null);
  // A press whose reply never came (a timeout, a dropped connection) or
  // came as a 5xx (the write commits before the reply is read together, so
  // a failure after it may follow a hand-over that went through) may have
  // been handed over: the next press of that prize sends the same submit
  // id, so it replays rather than paying again, and says so (a grown-up who
  // meant a second one presses again, with a fresh id). A 4xx (refused:
  // nothing written) or a reply ends it.
  const unanswered = useRef(new Map<string, string>());
  const full = data.prizes.length >= PRIZE_SHELF_MAX;
  const jar = data.jar;
  // A prize only for a learner archived since: still on the family's
  // shelf (and counted), named as such, and it saves as it is.
  const whose = (id: string) => data.learners.find((l) => l.id === id)?.name ?? null;
  const forWhom = (id: string) => (whose(id) ? `only for ${whose(id)}` : "only for a learner who was removed");
  /** Why this learner can't be handed `p` now, or null. */
  const cannot = (p: GrownUpPrize) =>
    p.onlyFor && p.onlyFor !== data.learnerId ? `It is ${forWhom(p.onlyFor)}.` : jar < p.cost ? `The treat jar needs ${p.cost - jar} more.` : null;
  return (
    <section className="flex flex-col gap-2" data-testid="shelf-editor">
      <h4 className="font-medium text-fg">The prize shelf</h4>
      <p className="text-fg-3">
        Small treats paid from the treat jar ({jar} {jar === 1 ? "sticker" : "stickers"} in it now). One shelf for the family, up to {PRIZE_SHELF_MAX}.
      </p>
      {data.prizes.length > 0 && (
        <ul className="flex flex-col gap-1">
          {data.prizes.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-raised px-3 py-2" data-testid="shelf-prize">
              <span className="text-2xl" aria-hidden="true">
                {iconOf(p.icon)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-medium text-fg">{p.name}</span>{" "}
                <span className="text-fg-3">
                  {p.cost} {p.cost === 1 ? "sticker" : "stickers"}
                  {p.onlyFor ? `, ${forWhom(p.onlyFor)}` : ""}
                </span>
                {cannot(p) && (
                  <span id={`why-${p.id}`} className="block text-fg-3" data-testid="shelf-why">
                    {cannot(p)}
                  </span>
                )}
              </span>
              {/* The price shown and a submit id per hand-over: a fresh one per
                  press, except after a press that got no answer (above). */}
              <Button
                variant="primary"
                className="px-2 py-1"
                disabled={busy || !!cannot(p)}
                aria-describedby={cannot(p) ? `why-${p.id}` : undefined}
                onClick={() => {
                  const submitId = unanswered.current.get(p.id) ?? newSubmitId();
                  unanswered.current.set(p.id, submitId);
                  void run(
                    async () => {
                      try {
                        const r = await handOverPrize(pin, p.id, { cost: p.cost, submitId });
                        unanswered.current.delete(p.id);
                        return r;
                      } catch (e) {
                        if (e instanceof ApiError && e.status < 500) unanswered.current.delete(p.id);
                        throw e;
                      }
                    },
                    (r) => ((r as HandOverReply).replayed ? `${p.name} had already been handed over: nothing more was spent.` : `Handed over: ${p.name}.`),
                  );
                }}
                data-testid="shelf-handover"
              >
                Hand over
              </Button>
              <Button className="px-2 py-1" disabled={busy} onClick={() => setEditing(p)}>
                Change
              </Button>
              <Button variant="ghost" className="px-2 py-1" disabled={busy} onClick={() => void run(() => removePrize(pin, p.id), `Took ${p.name} off the shelf.`)} data-testid="shelf-remove">
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <PrizeForm
          key={editing === "new" ? "new" : editing.id}
          prize={editing === "new" ? null : editing}
          learners={data.learners}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={(body) =>
            void run(async () => {
              if (editing === "new") await addPrize(pin, body);
              else await editPrize(pin, editing.id, body);
              setEditing(null);
            }, editing === "new" ? `Put ${body.name} on the shelf.` : `Saved ${body.name}.`)
          }
        />
      ) : (
        <div>
          <Button disabled={busy || full} onClick={() => setEditing("new")} data-testid="shelf-add">
            {full ? "The shelf is full" : "Add a prize"}
          </Button>
        </div>
      )}
    </section>
  );
}

function PrizeForm({ prize, learners, busy, onSave, onCancel }: { prize: GrownUpPrize | null; learners: { id: string; name: string }[]; busy: boolean; onSave: (b: PrizeRequest) => void; onCancel: () => void }) {
  const [name, setName] = useState(prize?.name ?? "");
  const [icon, setIcon] = useState<PrizeIcon>(prize?.icon ?? "gift");
  // The cost as typed, checked on leaving the box and on save (GoalEditor's pieces).
  const [cost, setCost] = useState(String(prize?.cost ?? 10));
  const [costBad, setCostBad] = useState<string | null>(null);
  const [onlyFor, setOnlyFor] = useState<string>(prize?.onlyFor ?? "");
  // Only for a learner archived since: kept as an option, so Save works.
  const removed = prize?.onlyFor && !learners.some((l) => l.id === prize.onlyFor) ? prize.onlyFor : null;
  return (
    <form
      className="flex flex-col gap-2 rounded-xl border border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const n = readWhole(cost, PRIZE_COST_MIN, PRIZE_COST_MAX);
        setCostBad(n.error ?? null);
        if (n.error !== undefined) return;
        onSave({ name: name.trim(), icon, cost: n.value, onlyFor: onlyFor || null });
      }}
      data-testid="prize-form"
    >
      {!prize && (
        <div className="flex flex-wrap gap-2" aria-label="Ideas">
          {PRIZE_SUGGESTIONS.map((s) => (
            <button
              key={s.name}
              type="button"
              onClick={() => {
                setName(s.name);
                setIcon(s.icon);
                setCost(String(s.cost));
                setCostBad(null);
              }}
              className="rounded-full border border-line px-3 py-1 text-fg-2 hover:bg-raised"
              data-testid="prize-suggestion"
            >
              <span aria-hidden="true">{PRIZE_ICONS[s.icon]}</span> {s.name}
            </button>
          ))}
        </div>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-fg-3">Prize</span>
        <input className={inputClass} maxLength={PRIZE_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. a trip to the park" data-testid="prize-name" />
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-fg-3">Picture</legend>
        <div className="flex flex-wrap gap-1">
          {(Object.keys(PRIZE_ICONS) as PrizeIcon[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={icon === k}
              aria-label={k.replace("-", " ")}
              onClick={() => setIcon(k)}
              className={`grid size-10 place-items-center rounded-lg text-2xl ${icon === k ? "bg-accent-soft ring-2 ring-accent" : "hover:bg-raised"}`}
            >
              {PRIZE_ICONS[k]}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-fg-3">Stickers it costs</span>
          <input
            className={`${inputClass} w-24`}
            inputMode="numeric"
            value={cost}
            onChange={(e) => {
              setCost(e.target.value);
              if (costBad && !readWhole(e.target.value, PRIZE_COST_MIN, PRIZE_COST_MAX).error) setCostBad(null);
            }}
            onBlur={() => setCostBad(readWhole(cost, PRIZE_COST_MIN, PRIZE_COST_MAX).error ?? null)}
            aria-invalid={costBad ? true : undefined}
            aria-describedby="prize-cost-help"
            data-testid="prize-cost"
          />
        </label>
        {(learners.length > 1 || removed) && (
          <label className="flex flex-col gap-1">
            <span className="text-fg-3">For</span>
            <select className={`${inputClass} w-auto`} value={onlyFor} onChange={(e) => setOnlyFor(e.target.value)} data-testid="prize-only-for">
              <option value="">Every child</option>
              {learners.map((l) => (
                <option key={l.id} value={l.id}>
                  Only {l.name}
                </option>
              ))}
              {removed && <option value={removed}>Only a learner who was removed</option>}
            </select>
          </label>
        )}
      </div>
      <p id="prize-cost-help" className={costBad ? "text-err" : "text-fg-3"} data-testid="prize-cost-help">
        {costBad ?? `From ${PRIZE_COST_MIN} to ${PRIZE_COST_MAX} stickers.`}
      </p>
      <div className="flex gap-2">
        <Button variant="primary" type="submit" disabled={busy || !name.trim()} data-testid="prize-save">
          {prize ? "Save" : "Put it on the shelf"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** For the corner's summary card: nothing set up yet. */
export function RewardsInvite() {
  return (
    <Card className="!rounded-3xl text-center text-sm text-fg-3" data-testid="rewards-invite">
      Grown-ups: set up a big build (a real toy to build toward) and a prize shelf under “For grown-ups” below.
    </Card>
  );
}
