import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../api";
import {
  addStickers, checkPin, moveSticker, removeSticker, setPin, stickerBook, stickerLedger, type BuildGoal, type Sticker, type StickerBookReply, type StickerLedgerReply, type StickerPlace,
} from "../stickerApi";
import { Mochi } from "./Mascots";
import { BuildCard, GrownUpRewards, PrizeShelf } from "./Rewards";
import { BuildGlyph, JarCount, JarGlyph, Piles, PlaceStickers, StarGlyph, StickerFace } from "./Stickers";
import { useWordPlayer } from "./useWordPlayer";
import { Button, Card, inputClass } from "./ui";

/* The sticker book (docs/DATA.md §Stickers and the grown-up PIN, §The big
 * build and the prize shelf): a kids learner's page in the menu. The
 * stickers are a picture dictionary of the words the child has practised
 * (tap one to hear it); the big build (its goal's picture filling in, once
 * a grown-up set one up) and the treat jar; the prize shelf with a bar
 * toward each prize; any stickers still waiting to be placed. A sticker a
 * finished build or a prize used up stays in the book with a little gift
 * on it. No score, no streak, nothing to fail at.
 *
 * Below, a small grown-up corner behind the account's 4-digit PIN: choose
 * or change the PIN (with the account's password), the big build's goal
 * and the prize shelf (Rewards.tsx GrownUpRewards), add stickers with a
 * note, take one away, move a placed one between the piles, and the recent
 * changes. The PIN typed is kept in this corner's state only while it is
 * open and sent with every grown-up request; the server checks it each
 * time (web/server/pin.ts). Closing the corner forgets it. */

const errText = (e: unknown) => (e instanceof ApiError ? e.message : String((e as Error)?.message || e));

export default function StickerBookView() {
  const [book, setBook] = useState<StickerBookReply | null>(null);
  // The stickers waiting when the book was read: the tray to place them
  // from, kept while the child places them (so the cheer at the end shows).
  const [tray, setTray] = useState<Sticker[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const hear = useWordPlayer();
  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    const ctrl = new AbortController();
    stickerBook(ctrl.signal).then(
      (b) => {
        setBook(b);
        setTray(b.stickers.filter((s) => s.pile === "waiting"));
        setError(null);
      },
      (e) => {
        if (!ctrl.signal.aborted) setError(errText(e));
      },
    );
    return () => ctrl.abort();
  }, [round]);

  if (error) return <p className="text-sm text-err">Couldn't open the sticker book: {error}</p>;
  if (!book) {
    return (
      <div className="flex justify-center py-16" role="status" aria-label="Opening the sticker book">
        <Mochi mood="thinking" size={112} />
      </div>
    );
  }
  if (!book.kids) return <p className="text-sm text-fg-3">The sticker book is for kids learners.</p>;

  const waiting = book.stickers.filter((s) => s.pile === "waiting");
  const kept = book.stickers.filter((s) => s.pile !== "waiting");
  // A placed sticker joins the book (and the piles) at once.
  const placed = (s: Sticker, piles: StickerBookReply["piles"], goal: BuildGoal | null) =>
    setBook((b) => (b ? { ...b, piles, goal, stickers: b.stickers.map((x) => (x.id === s.id ? s : x)) } : b));
  // A goal a grown-up changed starts the tray afresh with it.
  const goalKey = book.goal ? `${book.goal.id}:${book.goal.kind}:${book.goal.pieces}:${book.goal.name}` : "none";
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 pb-10" data-testid="sticker-book">
      <header className="flex items-center gap-3">
        <Mochi mood="happy" size={64} />
        <h2 className="text-2xl font-semibold text-fg">My sticker book</h2>
      </header>

      {tray.length > 0 && (
        <Card className="flex flex-col items-center gap-3 !rounded-3xl" data-testid="stickers-waiting">
          {waiting.length > 0 && (
            <p className="text-lg font-semibold text-fg">{waiting.length === 1 ? "1 sticker to place" : `${waiting.length} stickers to place`}</p>
          )}
          {/* Keyed by the tray: a grown-up's add, read again, starts a fresh one. */}
          <PlaceStickers key={`${tray.map((s) => s.id).join()}|${goalKey}`} stickers={tray} piles={book.piles} goal={book.goal} onPlaced={placed} onHandedOver={reload} />
        </Card>
      )}

      {/* The tray shows the piles while it is open; one set at a time. With a
          goal, the build is its own card (its picture, how many more, and
          the hand-over once it is complete). */}
      {tray.length === 0 && (
        <Card className="flex flex-col items-center gap-3 !rounded-3xl">
          {book.goal ? (
            <>
              <BuildCard key={goalKey} goal={book.goal} onBuild={book.piles.build} onHandedOver={reload} onStale={reload} />
              <JarCount n={book.piles.jar} />
            </>
          ) : (
            <Piles piles={book.piles} />
          )}
        </Card>
      )}

      {/* Not keyed by the jar: its celebration outlives the book read again. */}
      <PrizeShelf shelf={book.shelf} jar={book.piles.jar} onHandedOver={reload} />

      {kept.length > 0 ? (
        <ul className="grid grid-cols-3 gap-x-2 gap-y-5 sm:grid-cols-4 md:grid-cols-5" aria-label="My stickers" data-testid="sticker-grid">
          {kept.map((s) => (
            <li key={s.id} className="flex justify-center">
              <button
                type="button"
                onClick={() => hear(s)}
                disabled={!s.hear}
                aria-label={s.word ? (s.hear ? `Hear ${s.word}` : s.word) : "A star sticker"}
                className="relative rounded-2xl p-1 focus-visible:outline-4 focus-visible:outline-accent disabled:cursor-default motion-safe:active:scale-95"
                data-testid="sticker"
              >
                <StickerFace sticker={s} size="md" />
                <span className="absolute -top-1 -right-1" aria-hidden="true">
                  {s.pile === "build" ? <BuildGlyph className="size-6" /> : s.pile === "jar" ? <JarGlyph className="size-6" /> : s.pile === "spent" ? <span className="text-lg leading-none" title="Used for a treat">🎁</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        tray.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <StarGlyph className="size-14" />
            <p className="text-base text-fg-2">Stickers come from talking with Mochi on Go and from the word game.</p>
          </div>
        )
      )}

      <GrownUpCorner book={book} onChanged={reload} />
    </div>
  );
}

/* ------------------------------ the grown-up corner ------------------------------ */

/** How long an unlocked grown-up corner stays unlocked with nothing done. */
const CORNER_IDLE_MS = 3 * 60 * 1000;

function GrownUpCorner({ book, onChanged }: { book: StickerBookReply; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [pin, setPinValue] = useState<string | null>(null);
  // One function for the panel's life: it is in the ledger effect's deps.
  const forget = useCallback(() => setPinValue(null), []);
  // A corner left open is forgotten after a quiet while (a change to the
  // book is activity), so a device handed back to the child asks again.
  useEffect(() => {
    if (pin === null) return;
    const t = setTimeout(forget, CORNER_IDLE_MS);
    return () => clearTimeout(t);
  }, [pin, book, forget]);
  if (!open) {
    return (
      <div className="flex justify-center pt-4">
        <Button variant="ghost" className="text-sm" onClick={() => setOpen(true)} data-testid="grownup-open">
          For grown-ups
        </Button>
      </div>
    );
  }
  const close = () => {
    setOpen(false);
    setPinValue(null);
  };
  return (
    <Card className="flex flex-col gap-4 text-sm" data-testid="grownup-corner">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium text-fg">For grown-ups</h3>
        <Button variant="ghost" className="px-2 py-1" onClick={close}>
          Close
        </Button>
      </div>
      {!book.pin.set ? (
        <ChoosePin first onDone={onChanged} />
      ) : pin === null ? (
        <PinEntry lockedFor={book.pin.lockedFor} onPin={setPinValue} />
      ) : (
        <GrownUpPanel book={book} pin={pin} onChanged={onChanged} onLocked={forget} />
      )}
    </Card>
  );
}

/** Choose (or change) the PIN: four digits, and the account's password. */
function ChoosePin({ first = false, onDone }: { first?: boolean; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      await setPin({ password, pin: value });
      setPassword("");
      setValue("");
      setNote({ ok: true, text: first ? "PIN chosen." : "PIN changed." });
      onDone();
    } catch (err) {
      setNote({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => void submit(e)} data-testid="pin-choose">
      <p className="text-fg-2">
        {first
          ? "Choose a 4-digit PIN for the grown-up side of the sticker book. It keeps adding and moving stickers, the big build and the prize shelf away from little hands."
          : "Change the PIN. A forgotten PIN is changed the same way."}
      </p>
      <label className="flex flex-col gap-1">
        <span className="text-fg-3">The account's password</span>
        <input className={inputClass} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="pin-password" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-fg-3">New PIN (4 digits)</span>
        <input
          className={`${inputClass} max-w-32 tracking-[0.4em]`}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          pattern="[0-9]{4}"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 4))}
          data-testid="pin-new"
        />
      </label>
      <div className="flex items-center gap-2">
        <Button variant="primary" type="submit" disabled={busy || value.length !== 4 || !password}>
          {first ? "Choose PIN" : "Change PIN"}
        </Button>
        {note && <span className={note.ok ? "text-accent" : "text-err"}>{note.text}</span>}
      </div>
    </form>
  );
}

/** Type the PIN to open the corner (checked by the server; each later call sends it again). */
function PinEntry({ lockedFor, onPin }: { lockedFor: number; onPin: (pin: string) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(lockedFor > 0 ? `Too many wrong tries. Wait ${lockedFor} seconds.` : null);
  const [forgot, setForgot] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      await checkPin(value);
      onPin(value);
    } catch (err) {
      setNote(errText(err));
      setValue("");
    } finally {
      setBusy(false);
    }
  }
  if (forgot) return <ChoosePin onDone={() => setForgot(false)} />;
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => void submit(e)} data-testid="pin-entry">
      <label className="flex flex-col gap-1">
        <span className="text-fg-3">Grown-up PIN</span>
        <input
          className={`${inputClass} max-w-32 tracking-[0.4em]`}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 4))}
          data-testid="pin-input"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" type="submit" disabled={busy || value.length !== 4} data-testid="pin-submit">
          Open
        </Button>
        <Button variant="ghost" onClick={() => setForgot(true)}>
          Forgot the PIN?
        </Button>
        {note && <span className="text-err">{note}</span>}
      </div>
    </form>
  );
}

const PILE_NAME: Record<string, string> = { waiting: "to place", build: "the big build", jar: "the treat jar", removed: "taken away", spent: "used for a treat" };
const REASON: Record<string, string> = { earned: "Earned", added: "Added", placed: "Placed", moved: "Moved", removed: "Taken away", spent: "Spent", built: "Built" };

function GrownUpPanel({ book, pin, onChanged, onLocked }: { book: StickerBookReply; pin: string; onChanged: () => void; onLocked: () => void }) {
  const [ledger, setLedger] = useState<StickerLedgerReply | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(1);
  const [where, setWhere] = useState<"waiting" | StickerPlace>("waiting");
  const [why, setWhy] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);

  const loadLedger = useCallback(() => {
    stickerLedger(pin).then(setLedger, (e) => {
      if (e instanceof ApiError && (e.code === "pin_wrong" || e.code === "pin_locked")) onLocked();
      else setNote({ ok: false, text: errText(e) });
    });
  }, [pin, onLocked]);
  useEffect(loadLedger, [loadLedger, book]);

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      setNote({ ok: true, text: done });
      setWhy("");
      setPicked(null);
      onChanged();
    } catch (e) {
      if (e instanceof ApiError && (e.code === "pin_wrong" || e.code === "pin_locked")) return onLocked();
      setNote({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  // A sticker a hand-over used up stays in the book but can't be moved.
  const movable = book.stickers.filter((s) => s.pile !== "spent");
  const chosen = movable.find((s) => s.id === picked) ?? null;
  return (
    <div className="flex flex-col gap-5" data-testid="grownup-panel">
      <GrownUpRewards pin={pin} piles={book.piles} onChanged={onChanged} onLocked={onLocked} />

      <section className="flex flex-col gap-2">
        <h4 className="font-medium text-fg">Add stickers</h4>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-fg-3">How many</span>
            <input className={`${inputClass} w-20`} type="number" min={1} max={10} value={count} onChange={(e) => setCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} data-testid="add-count" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-fg-3">Where</span>
            <select className={`${inputClass} w-auto`} value={where} onChange={(e) => setWhere(e.target.value as typeof where)}>
              <option value="waiting">For the child to place</option>
              <option value="build">On the big build</option>
              <option value="jar">In the treat jar</option>
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-fg-3">Note (optional)</span>
          <input className={inputClass} maxLength={120} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. a great day at the park" data-testid="add-note" />
        </label>
        <div>
          <Button variant="primary" disabled={busy} onClick={() => void run(() => addStickers(pin, { count, where, ...(why.trim() ? { note: why.trim() } : {}) }), count === 1 ? "Added a sticker." : `Added ${count} stickers.`)} data-testid="add-submit">
            Add
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h4 className="font-medium text-fg">Move or take away a sticker</h4>
        {movable.length === 0 ? (
          <p className="text-fg-3">No stickers yet.</p>
        ) : (
          <ul className="flex max-h-56 flex-wrap gap-2 overflow-y-auto" aria-label="Pick a sticker">
            {movable.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={picked === s.id}
                  onClick={() => setPicked(picked === s.id ? null : s.id)}
                  className={`rounded-xl p-1 ${picked === s.id ? "bg-accent-soft ring-2 ring-accent" : "hover:bg-raised"}`}
                  data-testid="grownup-sticker"
                >
                  <StickerFace sticker={s} size="sm" />
                  <span className="block text-xs text-fg-3">{PILE_NAME[s.pile]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {chosen && <ChosenActions sticker={chosen} busy={busy} why={why} setWhy={setWhy} run={run} pin={pin} />}
      </section>

      {note && <p className={note.ok ? "text-accent" : "text-err"} role="status">{note.text}</p>}

      <section className="flex flex-col gap-1">
        <h4 className="font-medium text-fg">Recent changes</h4>
        {!ledger ? (
          <p className="text-fg-3">…</p>
        ) : ledger.moves.length === 0 ? (
          <p className="text-fg-3">Nothing yet.</p>
        ) : (
          <ul className="flex max-h-56 flex-col gap-0.5 overflow-y-auto text-fg-2" data-testid="grownup-ledger">
            {ledger.moves.map((m) => (
              <li key={m.id}>
                <span className="text-fg-3">{new Date(m.at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}</span> {REASON[m.reason]}
                {m.word ? ` “${m.word}”` : " a star"}
                {m.reason === "removed" || m.to === "waiting" || m.to === "spent" ? "" : ` to ${PILE_NAME[m.to]}`}
                {m.note ? `: ${m.note}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        {changing ? (
          // The PIN held here is the old one now: ask for the new one,
          // rather than send a wrong try with the next action.
          <ChoosePin onDone={() => { setChanging(false); onLocked(); }} />
        ) : (
          <div>
            <Button variant="ghost" className="px-2 py-1" onClick={() => setChanging(true)}>
              Change the PIN
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

function ChosenActions({ sticker, busy, why, setWhy, run, pin }: { sticker: Sticker; busy: boolean; why: string; setWhy: (v: string) => void; run: (fn: () => Promise<unknown>, done: string) => Promise<void>; pin: string }) {
  const name = sticker.word ? `“${sticker.word}”` : "the star";
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-raised p-3" data-testid="grownup-chosen">
      <div className="flex flex-wrap gap-2">
        {(["build", "jar"] as const)
          .filter((p) => p !== sticker.pile)
          .map((p) => (
            <Button key={p} disabled={busy} onClick={() => void run(() => moveSticker(pin, sticker.id, p), `Moved ${name} to ${PILE_NAME[p]}.`)} data-testid={`move-${p}`}>
              Move to {PILE_NAME[p]}
            </Button>
          ))}
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-fg-3">Why it is taken away (optional)</span>
        <input className={inputClass} maxLength={120} value={why} onChange={(e) => setWhy(e.target.value)} data-testid="remove-note" />
      </label>
      <div>
        <Button disabled={busy} onClick={() => void run(() => removeSticker(pin, sticker.id, why.trim()), `Took ${name} away.`)} data-testid="remove-submit">
          Take it away
        </Button>
      </div>
    </div>
  );
}
