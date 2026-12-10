import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { speaks } from "../learners";
import { flagFor } from "../../shared/flags";
import { ApiError, archiveLearner, createLearner, getContent, updateLearner } from "../api";
import { AVATARS, AVATAR_GROUPS, isAvatarId } from "../../shared/avatars";
import type { ContentReply, LearnerInfo, MeReply, Mode } from "../types";
import { languageLine } from "../draft";
import { LearnerAvatar } from "./Avatar";
import { AvatarPicture } from "./Avatars";
import { Flag } from "./Flag";
import { LanguageFields } from "./LanguagePanel";
import { Mochi } from "./Mascots";
import { Badge, Button, Card, inputClass } from "./ui";

/* "Who's practicing?" — after login, whenever the session has no learner,
 * and from the app's menu to add, edit (the name and the picture) or archive one. A learner is adult or kids;
 * picking one opens the app in that mode, on the language it practised last
 * (each card lists its languages; the app's account menu adds more). A
 * user the CLI made starts with none, so this opens straight on Add. */
export default function LearnerPicker({
  me,
  error,
  onPick,
  onChanged,
  onCancel,
  onLogout,
}: {
  me: MeReply;
  error: string | null;
  /** Pick a learner: on `languageId` when a stamp was pressed (ld-hyl),
   *  else on the language they last practised. */
  onPick: (id: string, languageId?: string) => void;
  /** A learner was added or archived: re-read the list. */
  onChanged: () => Promise<void>;
  /** Back to the app without changing learner (only when one is active). */
  onCancel?: () => void;
  onLogout: () => void;
}) {
  const [adding, setAdding] = useState(me.learners.length === 0);
  const [message, setMessage] = useState<string | null>(null);
  /** The learner whose name and picture are being edited, one at a time. */
  const [editing, setEditing] = useState<string | null>(null);
  // Opened from the app (Switch learner, which has Back): focus lands on
  // the heading, not on <body>, and Escape is Back (ld-8eq).
  // Once per opening: `onCancel` is a new function each render, so the
  // effect keys on whether there is a Back and reads the latest through a ref.
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });
  const canCancel = !!onCancel;
  useEffect(() => {
    if (!canCancel) return;
    headingRef.current?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) cancelRef.current?.();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [canCancel]);

  async function archive(l: LearnerInfo) {
    if (!window.confirm(`Archive ${l.name}? They leave this list; their profile is kept.`)) return;
    try {
      await archiveLearner(l.id);
      setMessage(null);
      await onChanged();
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : String(e));
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center gap-6 p-4 pt-16">
      <div className="flex flex-col items-center gap-2 text-center">
        <Mochi size={64} mood="happy" />
        <h1 ref={headingRef} tabIndex={-1} className="font-[family-name:var(--font-display)] text-2xl font-semibold text-fg outline-none">
          Who's practicing?
        </h1>
        <p className="text-sm text-fg-3">
          Logged in as {me.user?.username}.{" "}
          <button type="button" className="underline hover:text-fg-2" onClick={onLogout}>
            Log out
          </button>
          {onCancel && (
            <>
              {" · "}
              <button type="button" className="underline hover:text-fg-2" onClick={onCancel}>
                Back
              </button>
            </>
          )}
        </p>
      </div>
      {(error || message) && <p className="text-sm text-err">{message ?? error}</p>}
      <ul className="grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2" data-testid="learner-list">
        {me.learners.map((l) => (
          <li key={l.id} className={editing === l.id ? "sm:col-span-2" : undefined}>
            {editing === l.id ? (
              <EditLearner
                learner={l}
                learners={me.learners}
                onCancel={() => setEditing(null)}
                onSaved={async () => {
                  setEditing(null);
                  setMessage(null);
                  await onChanged();
                }}
              />
            ) : (
              // The card says it can be chosen (ld-8eq): hovering or focusing
              // its pick button lifts the whole card, rings it and moves the
              // →; Edit and Archive below are their own presses.
              <Card className="relative flex h-full flex-col gap-2 transition-[border-color,box-shadow,background-color,translate] duration-100 has-[[data-pick]:hover]:-translate-y-0.5 has-[[data-pick]:hover]:border-accent has-[[data-pick]:hover]:bg-raised has-[[data-pick]:hover]:shadow-md has-[[data-pick]:focus-visible]:border-accent has-[[data-pick]:focus-visible]:ring-2 has-[[data-pick]:focus-visible]:ring-accent motion-reduce:has-[[data-pick]:hover]:translate-y-0">
                <button
                  type="button"
                  data-pick
                  className="group flex cursor-pointer flex-col gap-3 rounded-xl text-left outline-none"
                  onClick={() => onPick(l.id)}
                  data-testid={`pick-${l.name}`}
                >
                  <span className="flex w-full items-center gap-3">
                    <LearnerAvatar learner={l} learners={me.learners} size={48} />
                    <span className="flex min-w-0 flex-1 flex-col items-start">
                      <span className="flex flex-wrap items-center gap-2 font-[family-name:var(--font-display)] text-lg font-semibold text-fg">
                        {l.name}
                        {l.mode === "kids" && <Badge tone="accent">Kids</Badge>}
                        {me.learner?.id === l.id && <Badge>Now</Badge>}
                      </span>
                      {/* What the learner speaks, once, under the name: every
                          language their languages are learned from (ld-6uq),
                          not "English →" on each stamp (ld-7tm). */}
                      {speaks(l) && <span className="text-xs text-fg-3">Speaks {speaks(l)}</span>}
                    </span>
                    <span aria-hidden="true" className="pl-2 text-xl text-fg-3 transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-accent group-focus-visible:text-accent motion-reduce:group-hover:translate-x-0">
                      →
                    </span>
                  </span>
                </button>
                {/* The languages as stamps (ld-7tm), each its own press
                    (ld-hyl): it picks this learner on that language, where
                    the card's own press lands on the last-used one. Outside
                    the card's button (a button can't hold buttons). The flag
                    and level in sight, the full line on hover (title) and
                    as the press's name; no flag: the first two letters.
                    The language this session is on, if it's this learner's,
                    is ringed. */}
                <div className="flex flex-wrap gap-2 border-t border-line pt-3" data-testid={`languages-${l.name}`}>
                  {l.languages.length === 0 && <span className="text-sm text-fg-3">No languages set yet</span>}
                  {l.languages.map((g) => {
                    const current = me.language?.id === g.id;
                    return (
                      <button
                        type="button"
                        key={g.id}
                        title={languageLine(g)}
                        aria-label={`${l.name}: ${languageLine(g)}`}
                        aria-current={current || undefined}
                        onClick={() => onPick(l.id, g.id)}
                        data-testid={`pick-${l.name}-${g.target_language}`}
                        className={`inline-flex min-w-12 cursor-pointer flex-col items-center gap-0.5 rounded-lg border bg-raised px-1 pt-1.5 pb-1 leading-none shadow-sm transition-[border-color,translate,box-shadow] duration-100 outline-none hover:-translate-y-0.5 hover:border-accent hover:shadow-md focus-visible:ring-2 focus-visible:ring-fg focus-visible:ring-offset-2 focus-visible:ring-offset-(--ground) motion-reduce:hover:translate-y-0 ${current ? "border-accent ring-1 ring-accent" : "border-line-strong"}`}
                      >
                        <span aria-hidden="true" className="text-2xl leading-none">
                          {flagFor(g.locale) ? (
                            <Flag locale={g.locale} />
                          ) : (
                            <span className="text-xs font-semibold text-fg-2 uppercase">{(g.target_language || "?").slice(0, 2)}</span>
                          )}
                        </span>
                        {g.level && (
                          <span aria-hidden="true" className="px-0.5 text-[0.625rem] font-medium whitespace-nowrap text-fg-3">
                            {g.level}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-auto flex justify-end gap-4">
                  <button type="button" className="text-sm text-fg-3 hover:text-fg hover:underline sm:text-xs" onClick={() => setEditing(l.id)} data-testid={`edit-${l.name}`}>
                    Edit name or picture
                  </button>
                  <button type="button" className="text-sm text-fg-3 hover:text-err hover:underline sm:text-xs" onClick={() => void archive(l)}>
                    Archive
                  </button>
                </div>
              </Card>
            )}
          </li>
        ))}
        <li>
          {adding ? (
            <AddLearner
              onCancel={me.learners.length ? () => setAdding(false) : undefined}
              onAdded={async (l) => {
                setAdding(false);
                await onChanged();
                onPick(l.id);
              }}
            />
          ) : (
            <button
              type="button"
              className="flex h-full min-h-24 w-full items-center justify-center rounded-2xl border border-dashed border-line-strong text-sm font-medium text-fg-2 hover:bg-raised hover:text-fg"
              onClick={() => setAdding(true)}
              data-testid="add-learner"
            >
              + Add a learner
            </button>
          )}
        </li>
      </ul>
    </main>
  );
}

/** A learner's name and picture, edited in place of their card (the mode
 *  can't change, and a language is edited from the account menu). */
function EditLearner({ learner, learners, onSaved, onCancel }: { learner: LearnerInfo; learners: LearnerInfo[]; onSaved: () => void | Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(learner.name);
  const [avatar, setAvatar] = useState<string | null>(isAvatarId(learner.avatar) ? learner.avatar : null);
  // The language a new one starts from (ld-qaj): the learner's own native
  // language. Each language keeps its own (ld-6uq); this changes none of them.
  const [native, setNative] = useState(learner.native_language);
  const [names, setNames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getContent(learner.mode).then(
      (c) => live && setNames(c.languages.map((l) => l.name)),
      () => live && setNames([]),
    );
    return () => {
      live = false;
    };
  }, [learner.mode]);
  const options = [...new Set([learner.native_language, native, ...names])].filter(Boolean);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // The picture only when it changed: an id this build doesn't draw
      // (shown as none) survives a name-only edit.
      const start = isAvatarId(learner.avatar) ? learner.avatar : null;
      await updateLearner(learner.id, {
        name,
        ...(avatar === start ? {} : { avatar }),
        // Never a blank: it would leave new languages with no native language.
        ...(!native.trim() || native.trim() === learner.native_language.trim() ? {} : { native_language: native.trim() }),
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <Card>
      <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)} data-testid="edit-learner-form">
        <div className="flex items-center gap-3">
          <LearnerAvatar learner={{ id: learner.id, name: name || learner.name, avatar }} learners={learners} size={56} />
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-fg-2 sm:text-xs">
            Name
            <input className={inputClass} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </label>
        </div>
        <div className="flex flex-col gap-1 text-sm text-fg-2 sm:text-xs">
        <label className="flex flex-col gap-1">
          New languages are learned from
          {names.length > 0 ? (
            <select className={inputClass} value={native} onChange={(e) => setNative(e.target.value)} aria-describedby={`native-hint-${learner.id}`} data-testid="edit-learner-native">
              {options.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          ) : (
            <input className={inputClass} maxLength={80} value={native} onChange={(e) => setNative(e.target.value)} aria-describedby={`native-hint-${learner.id}`} data-testid="edit-learner-native" />
          )}
        </label>
        <span id={`native-hint-${learner.id}`} className="text-fg-3">Each language already added keeps its own; change one in its Profile.</span>
        </div>
        <AvatarPicker value={avatar} onChange={setAvatar} initial={<LearnerAvatar learner={{ id: learner.id, name: name || learner.name, avatar: null }} learners={learners} size={40} />} />
        {error && <p className="text-sm text-err">{error}</p>}
        <div className="flex items-center gap-2">
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            {busy ? "Saving…" : "Save"}
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** The pictures on offer, by kind, with "no picture" (the initial) first.
 *  One radio group: each picture is a 44 px target named for what it is. */
function AvatarPicker({ value, onChange, initial }: { value: string | null; onChange: (id: string | null) => void; initial: ReactNode }) {
  const option = (on: boolean) =>
    `inline-flex size-11 items-center justify-center rounded-full transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
      on ? "ring-3 ring-accent ring-offset-2 ring-offset-panel" : "hover:ring-2 hover:ring-line-strong hover:ring-offset-2 hover:ring-offset-panel"
    }`;
  return (
    <div role="radiogroup" aria-label="Picture" className="flex flex-col gap-2.5" data-testid="avatar-picker">
      <div className="flex items-center gap-3">
        <button type="button" role="radio" aria-checked={value === null} aria-label="No picture: the first letter of the name" title="No picture" className={option(value === null)} onClick={() => onChange(null)} data-testid="avatar-none">
          {initial}
        </button>
        <span className="text-sm text-fg-3 sm:text-xs">No picture, or pick one:</span>
      </div>
      {AVATAR_GROUPS.map((group) => (
        <div key={group} className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-fg-2 sm:text-xs">{group}</span>
          <div className="flex flex-wrap gap-2.5">
            {AVATARS.filter((a) => a.group === group).map((a) => (
              <button key={a.id} type="button" role="radio" aria-checked={value === a.id} aria-label={a.name} title={a.name} className={option(value === a.id)} onClick={() => onChange(a.id)} data-testid={`avatar-${a.id}`}>
                <AvatarPicture id={a.id} size={40} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The Add form: the learner and its first language (a learner always has
 *  one). The language and level pickers come from the chosen mode's library
 *  (its languages.yaml is shared; its levels are not). */
function AddLearner({ onAdded, onCancel }: { onAdded: (l: LearnerInfo) => void | Promise<void>; onCancel?: () => void }) {
  const [mode, setMode] = useState<Mode>("adult");
  const [library, setLibrary] = useState<ContentReply | null>(null);
  const [name, setName] = useState("");
  const [native, setNative] = useState("English");
  const [first, setFirst] = useState({ target_language: "", target_variant: "", level: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getContent(mode).then(
      (c) => {
        if (!live) return;
        setLibrary(c);
        setFirst((f) => ({ ...f, level: c.defaultLevel || (c.levels[0] ?? "") }));
      },
      () => live && setLibrary(null),
    );
    return () => {
      live = false;
    };
  }, [mode]);

  const languages = library?.languages ?? [];
  // Without a languages.yaml there is nothing to pick from, so nothing is required.
  const needsTarget = languages.length > 0 && !first.target_language;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { learner } = await createLearner({ name, mode, native_language: native, ...first });
      await onAdded(learner);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
      setBusy(false);
    }
  }

  const label = "flex flex-col gap-1 text-sm text-fg-2 sm:text-xs";
  return (
    <Card>
      <form className="flex flex-col gap-2.5" onSubmit={(e) => void submit(e)} data-testid="add-learner-form">
        <h2 className="font-medium text-fg">Add a learner</h2>
        <label className={label}>
          Name
          <input className={inputClass} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <div role="radiogroup" aria-label="Mode" className="flex rounded-md border border-line p-0.5 text-sm sm:text-xs">
          {(["adult", "kids"] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`flex-1 rounded px-2 py-1 font-medium transition-colors ${mode === m ? "bg-accent text-accent-ink" : "text-fg-2 hover:bg-raised hover:text-fg"}`}
            >
              {m === "adult" ? "Adult" : "Kids"}
            </button>
          ))}
        </div>
        {languages.length > 0 && (
          <>
            <label className={label}>
              Native language
              <select className={inputClass} value={native} onChange={(e) => setNative(e.target.value)}>
                {languages.map((l) => (
                  <option key={l.name}>{l.name}</option>
                ))}
              </select>
            </label>
          </>
        )}
        {library && <LanguageFields languages={languages} levels={library.levels} value={first} onChange={setFirst} />}
        {error && <p className="text-sm text-err">{error}</p>}
        <div className="flex items-center gap-2">
          <Button type="submit" variant="primary" disabled={busy || !name.trim() || needsTarget}>
            {busy ? "Adding…" : "Add"}
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
