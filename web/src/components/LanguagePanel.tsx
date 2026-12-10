import { useState, type FormEvent } from "react";
import { ApiError, archiveLanguage, createLanguage } from "../api";
import { languageLine } from "../draft";
import { Flag } from "./Flag";
import type { Language, LanguageInfo, LearnerInfo } from "../types";
import { Button, inputClass } from "./ui";

/* The account menu's languages section: which of the learner's languages
 * this session practises. Each language is its own profile (level, variant,
 * goals) with its own packs, drafts and History, so switching reloads the
 * app like a learner switch does (AuthGate keys App by the language). The
 * section also sets the current language's level (the same row the
 * profile section's Save writes), adds a language, and stops learning the
 * current one (an archive: its History, packs and phrase bank are kept but
 * hidden). A learner keeps at least one, so the last can't be stopped; the
 * button stays, disabled, and says why. It lives only while the menu is
 * open, so its asks (adding, stopping) start over each time. */
export function LanguagePanel({
  learner,
  language,
  languages,
  levels,
  defaultLevel = "",
  onSwitch,
  onChanged,
  onSaveLevel,
  packLevel = null,
  onClose,
}: {
  learner: LearnerInfo;
  /** The session's active language: one of learner.languages. */
  language: LanguageInfo;
  /** The library's languages and the mode's levels, for the Add form. */
  languages: Language[];
  levels: string[];
  /** The level the Add form starts at ("" = the first of `levels`). */
  defaultLevel?: string;
  onSwitch: (languageId: string) => void;
  /** A language was archived: re-read who's practising (the server moved
   *  this session to another of the learner's languages). */
  onChanged: () => Promise<void> | void;
  /** Save the current language's level (App reloads the library and the
   *  gate, as the profile section's Save does); an error sentence, or null. */
  onSaveLevel: (level: string) => Promise<string | null>;
  /** The loaded pack's own level override, which it keeps whatever the
   *  language's level is: said under the select. */
  packLevel?: string | null;
  /** Close the account menu (a switch reloads the app behind it). */
  onClose: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Stop learning asks in place, so the menu says exactly what is kept.
  const [stopping, setStopping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [levelNote, setLevelNote] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const name = language.target_language || "this language";
  const last = learner.languages.length <= 1;
  // A level outside the mode's list (typed before, or an older library) is
  // still shown, first, never silently replaced.
  const levelOptions = language.level && !levels.includes(language.level) ? [language.level, ...levels] : levels;

  const close = onClose;

  async function archive() {
    setBusy(true);
    try {
      await archiveLanguage(learner.id, language.id);
      close();
      await onChanged();
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function chooseLevel(level: string) {
    if (level === language.level) return;
    setBusy(true);
    setLevelNote(null);
    const error = await onSaveLevel(level);
    setBusy(false);
    setLevelNote(error ? { tone: "err", text: error } : { tone: "ok", text: `${name} is now ${level}` });
  }

  return (
    <div className="flex flex-col gap-3" data-testid="language-panel">
            <div role="radiogroup" aria-label="Practising" className="flex flex-col gap-1">
              {learner.languages.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={l.id === language.id}
                  data-testid={`language-${l.target_language}`}
                  onClick={() => {
                    if (l.id === language.id) return;
                    close();
                    onSwitch(l.id);
                  }}
                  className={`flex flex-col items-start rounded-md px-2.5 py-1.5 text-left text-sm transition-colors sm:text-xs ${
                    l.id === language.id ? "bg-accent text-accent-ink" : "text-fg-2 hover:bg-raised hover:text-fg"
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Flag locale={l.locale} />
                    {languageLine(l)}
                  </span>
                  {l.target_variant && <span className="opacity-80">{l.target_variant}</span>}
                </button>
              ))}
            </div>
            {levelOptions.length > 0 && (
              <div className="flex flex-col gap-1">
                <label className="flex items-center justify-between gap-3 text-sm text-fg-2 sm:text-xs">
                  <span className="whitespace-nowrap">Level</span>
                  <select
                    className={`${inputClass} w-auto min-w-24`}
                    value={language.level}
                    disabled={busy}
                    onChange={(e) => void chooseLevel(e.target.value)}
                    data-testid="language-menu-level"
                  >
                    {!language.level && <option value="">—</option>}
                    {levelOptions.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </label>
                {packLevel && packLevel !== language.level && (
                  <p className="text-sm text-fg-3 sm:text-xs" data-testid="language-pack-level">
                    This pack plays at {packLevel}.
                  </p>
                )}
                <p role="status" className={`text-sm sm:text-xs ${levelNote?.tone === "ok" ? "text-accent" : "text-err"} empty:hidden`} data-testid="language-level-note">
                  {levelNote?.text ?? ""}
                </p>
              </div>
            )}
            {adding ? (
              <AddLanguage
                learnerId={learner.id}
                languages={languages}
                levels={levels}
                defaultLevel={defaultLevel}
                taken={learner.languages.map((l) => l.target_language)}
                native={learner.native_language}
                onCancel={() => setAdding(false)}
                onAdded={(l) => {
                  close();
                  onSwitch(l.id);
                }}
              />
            ) : (
              <div className="flex flex-col gap-3">
                <Button className="self-start" onClick={() => setAdding(true)} data-testid="add-language">
                  + Add a language
                </Button>
                <div className="flex flex-col gap-2 border-t border-line pt-3">
                  {stopping ? (
                    <div role="alert" className="flex flex-col gap-2 rounded-md bg-err-soft p-2.5 text-sm text-fg sm:text-xs" data-testid="stop-language-confirm">
                      <p>
                        Stop learning {name}? It's archived for {learner.name}: it leaves this menu, and its History, saved packs and phrase bank are kept but
                        hidden. Adding {name} again later starts a fresh profile.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button className="border-err/60 text-err" disabled={busy} onClick={() => void archive()} data-testid="stop-language-yes">
                          {busy ? "Stopping…" : `Stop learning ${name}`}
                        </Button>
                        <Button variant="ghost" disabled={busy} onClick={() => setStopping(false)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Button
                        variant="ghost"
                        className="self-start border-err/40 text-err hover:bg-err-soft hover:text-err disabled:hover:bg-transparent"
                        disabled={last}
                        aria-describedby={last ? "stop-language-why" : undefined}
                        onClick={() => setStopping(true)}
                        data-testid="archive-language"
                      >
                        Stop learning {name}…
                      </Button>
                      {last && (
                        <p id="stop-language-why" className="text-sm text-fg-3 sm:text-xs">
                          A learner needs at least one language. Add another first.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
            {message && <p className="text-sm text-err sm:text-xs">{message}</p>}
            <p className="text-sm text-fg-3 sm:text-xs">Each language keeps its own level, packs, History and phrase bank.</p>
    </div>
  );
}

/** Target language, variant and level, for a new learner's first language
 *  and for a language added later: picked from languages.yaml, or typed when
 *  the library has none (the loader's documented fallback: the profile
 *  section shows free-text fields then too), so the forms still submit. */
export function LanguageFields({
  languages,
  levels,
  value,
  onChange,
}: {
  languages: Language[];
  levels: string[];
  value: { target_language: string; target_variant: string; level: string };
  onChange: (v: { target_language: string; target_variant: string; level: string }) => void;
}) {
  const variants = languages.find((l) => l.name === value.target_language)?.variants ?? [];
  const label = "flex flex-col gap-1 text-sm text-fg-2 sm:text-xs";
  if (languages.length === 0) {
    return (
      <>
        <label className={label}>
          Target language
          <input className={inputClass} maxLength={80} value={value.target_language} placeholder="e.g. German" onChange={(e) => onChange({ ...value, target_language: e.target.value })} data-testid="language-target" />
        </label>
        <label className={label}>
          Variant
          <input className={inputClass} maxLength={80} value={value.target_variant} placeholder="optional" onChange={(e) => onChange({ ...value, target_variant: e.target.value })} />
        </label>
        <LevelField levels={levels} value={value} onChange={onChange} />
      </>
    );
  }
  return (
    <>
      <label className={label}>
        Target language
        <select
          className={inputClass}
          value={value.target_language}
          required
          onChange={(e) => onChange({ ...value, target_language: e.target.value, target_variant: languages.find((l) => l.name === e.target.value)?.variants[0] ?? "" })}
          data-testid="language-target"
        >
          <option value="">—</option>
          {languages.map((l) => (
            <option key={l.name}>{l.name}</option>
          ))}
        </select>
      </label>
      {variants.length > 0 && (
        <label className={label}>
          Variant
          <select className={inputClass} value={value.target_variant} onChange={(e) => onChange({ ...value, target_variant: e.target.value })}>
            {variants.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      )}
      <LevelField levels={levels} value={value} onChange={onChange} />
    </>
  );
}

type LanguageValue = { target_language: string; target_variant: string; level: string };

/** The mode's levels as a select, or a text field for a mode with none. */
function LevelField({ levels, value, onChange }: { levels: string[]; value: LanguageValue; onChange: (v: LanguageValue) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-fg-2 sm:text-xs">
      Level
      {levels.length > 0 ? (
        <select className={inputClass} value={value.level} onChange={(e) => onChange({ ...value, level: e.target.value })} data-testid="language-level">
          {levels.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      ) : (
        <input className={inputClass} maxLength={80} value={value.level} onChange={(e) => onChange({ ...value, level: e.target.value })} data-testid="language-level" />
      )}
    </label>
  );
}

function AddLanguage({
  learnerId,
  languages,
  levels,
  defaultLevel,
  taken,
  native,
  onCancel,
  onAdded,
}: {
  learnerId: string;
  languages: Language[];
  levels: string[];
  defaultLevel: string;
  /** The learner's languages already: not offered (one profile per target
   *  language; a variant is a setting inside it). Typed in, the server
   *  refuses one with a 409 that says so. */
  taken: string[];
  /** The learner's native language: the "Learned from" a new one starts at. */
  native: string;
  onCancel: () => void;
  onAdded: (l: LanguageInfo) => void;
}) {
  const [value, setValue] = useState({ target_language: "", target_variant: "", level: defaultLevel || (levels[0] ?? "") });
  // Each language has its own native language (ld-6uq): Arabic may be
  // learned from German while Chinese is learned from English.
  const [from, setFrom] = useState(native || "English");
  // The learner's own stays offered even when the library doesn't list it.
  const fromOptions = [...new Set([native, from, ...languages.map((l) => l.name)])].filter(Boolean);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offered = languages.filter((l) => !taken.some((t) => t.trim().toLowerCase() === l.name.toLowerCase()));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { language } = await createLanguage(learnerId, { ...value, native_language: from });
      onAdded(language);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-col gap-2.5 rounded-md border border-line p-3" onSubmit={(e) => void submit(e)} data-testid="add-language-form">
      <h3 className="text-sm font-medium text-fg">Add a language</h3>
      <LanguageFields languages={offered} levels={levels} value={value} onChange={setValue} />
      <label className="flex flex-col gap-1 text-sm text-fg-2 sm:text-xs">
        Learned from
        {languages.length > 0 ? (
          <select className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} data-testid="language-native">
            {fromOptions.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        ) : (
          <input className={inputClass} maxLength={80} value={from} onChange={(e) => setFrom(e.target.value)} data-testid="language-native" />
        )}
      </label>
      {error && <p className="text-sm text-err sm:text-xs">{error}</p>}
      <div className="flex items-center gap-2">
        <Button type="submit" variant="primary" disabled={busy || !value.target_language}>
          {busy ? "Adding…" : "Add and switch"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
