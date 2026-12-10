import { useState } from "react";
import { ApiError, createLanguage } from "../api";
import type { ContentReply, LanguageInfo, LearnerInfo, ProfileRequest } from "../types";
import {
  OVERRIDE_FIELDS, choosePickerValue, emptyOverrides, formatSessionLine, profileDefault, profileValue, sessionValues, type Draft, type OverrideKey,
} from "../draft";
import { Button, inputClass } from "./ui";

/* The account menu's profile section: the Name field and the four
 * pickers, collapsed until opened (open at once when this pack overrides
 * something). Picking the profile's own value clears the override (see
 * draft.ts), so a saved pack carries only what differs from the active
 * learner's profile. "Save as my defaults" writes the name to the
 * learner and the native language, variant and level to the active language
 * (each language has its own native language since ld-6uq)
 * (the languages section above picks which). The target language is the
 * language profile's identity (its packs and History are in it), so picking
 * another one here is this pack's override only; to make it the default the
 * section offers to switch to the learner's profile in that language, or to
 * add one, and never rewrites the current profile. Goals and notes of the
 * active language are edited at the bottom. */
export function ProfilePanel({
  content,
  draft,
  learner,
  language,
  onSwitchLanguage,
  onChange,
  onSaveDefaults,
  onSaveLanguageNotes,
  onClose,
}: {
  content: ContentReply;
  draft: Draft;
  learner: LearnerInfo;
  /** The active language profile, whose defaults the pickers save to. */
  language: LanguageInfo;
  onSwitchLanguage: (id: string) => void;
  onChange: (d: Draft) => void;
  /** Writes the shown values to the active learner and language; resolves to an error
   *  sentence, or null when the profile (and the draft) now reflect them. */
  onSaveDefaults: (values: ProfileRequest) => Promise<string | null>;
  /** Writes the active language's goals and notes; resolves to an error sentence, or null. */
  onSaveLanguageNotes: (values: { goals: string; notes: string }) => Promise<string | null>;
  /** Close the account menu (a language switch reloads the app behind it). */
  onClose: () => void;
}) {
  const { profile, languages, levels } = content;
  const session = sessionValues(draft, profile);
  const pickers = languages.length > 0;
  const choose = (key: OverrideKey, value: string) => onChange(choosePickerValue(draft, profile, languages, key, value));
  const setOverride = (key: OverrideKey, value: string) => onChange({ ...draft, overrides: { ...draft.overrides, [key]: value } });
  const fallback = (key: OverrideKey) =>
    key === "native_language" ? profileValue(profile, key) || "English" : profileDefault(profile, key, session.target_language);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const dirty = OVERRIDE_FIELDS.some(({ key }) => session[key] !== profileValue(profile, key));
  const hasOverrides = OVERRIDE_FIELDS.some(({ key }) => draft.overrides[key] !== "");
  // This pack is in another language than the profile's: its defaults can't
  // be saved here (that would relabel this profile, packs and History and
  // all); the learner's profile in that language is where they belong.
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const profileTarget = language.target_language;
  const otherTarget = !!profileTarget.trim() && !!session.target_language.trim() && !same(session.target_language, profileTarget);
  const otherProfile = otherTarget ? learner.languages.find((l) => same(l.target_language, session.target_language)) : undefined;
  const [adding, setAdding] = useState(false);
  // Open at once when this pack has something of its own, and from then on
  // only the learner opens or shuts it. Following `hasOverrides` live would
  // shut it under them: Save as my defaults clears the overrides (and its
  // "Saved" line is in here), and so does picking the profile's own value.
  const [startOpen] = useState(hasOverrides);

  /** Leave this pack's language override behind in this profile's draft
   *  (it was only ever a try-out here), then switch to `id`. */
  function switchTo(id: string) {
    onChange({ ...draft, overrides: { ...draft.overrides, target_language: "", target_variant: "", level: "" } });
    onClose();
    onSwitchLanguage(id);
  }

  /** Add the pack's language as a new profile of the learner, at the shown
   *  variant, level and native language, and switch to it. */
  async function addTarget() {
    setAdding(true);
    setSaveMessage(null);
    try {
      const { language: made } = await createLanguage(learner.id, {
        target_language: session.target_language, target_variant: session.target_variant, level: session.level,
        native_language: session.native_language,
      });
      switchTo(made.id);
    } catch (e) {
      setSaveMessage({ tone: "err", text: e instanceof ApiError ? e.message : String(e) });
    } finally {
      setAdding(false);
    }
  }

  async function saveDefaults() {
    setSaving(true);
    setSaveMessage(null);
    // The target language only ever names this profile's own (otherTarget
    // disables the button), so the server's identity rule is never hit.
    const error = await onSaveDefaults(session);
    setSaving(false);
    setSaveMessage(error ? { tone: "err", text: error } : { tone: "ok", text: `Saved to ${session.learner_name || learner.name}'s ${session.target_language || "language"} profile` });
  }

  const names = languages.map((l) => l.name);
  const variants = languages.find((l) => l.name === session.target_language)?.variants ?? [];
  // "(none)" is offered only when choosing it does something — see draft.ts.
  const noneReachable = profileDefault(profile, "target_variant", session.target_language) === "";
  const variantOptions = noneReachable ? ["", ...variants] : variants;

  return (
    <details className="border-t border-line pt-3" open={startOpen || undefined} data-testid="profile-panel">
      <summary className="cursor-pointer text-sm font-medium text-fg select-none">
        Profile and this pack
        <span className="block text-sm font-normal text-fg-3 sm:text-xs" data-testid="profile-line">
          {formatSessionLine(session)}
          {hasOverrides ? " · this pack's own" : ""}
        </span>
      </summary>
      <div className="mt-3 flex flex-col gap-3">
            <div className="flex flex-col gap-2.5">
              <label className="flex flex-col gap-1 text-sm text-fg-2 sm:text-xs">
                Name
                <input
                  className={inputClass}
                  value={session.learner_name}
                  placeholder="Who is practising"
                  onChange={(e) => choose("learner_name", e.target.value)}
                  data-testid="profile-name"
                />
              </label>
              {pickers ? (
                <>
                  <Picker label="Native language" value={session.native_language} options={names} onChange={(v) => choose("native_language", v)} />
                  <Picker label="Target language" value={session.target_language} options={names} onChange={(v) => choose("target_language", v)} />
                  {variants.length === 0 && !session.target_variant ? (
                    <Picker label="Variant" value="" options={[""]} emptyLabel="No variants" disabled onChange={() => {}} />
                  ) : (
                    <Picker label="Variant" value={session.target_variant} options={variantOptions} emptyLabel="(none)" onChange={(v) => choose("target_variant", v)} />
                  )}
                  <Picker label="Level" value={session.level} options={levels} onChange={(v) => choose("level", v)} />
                </>
              ) : (
                OVERRIDE_FIELDS.filter(({ key }) => key !== "learner_name").map(({ key, label }) => (
                  <label key={key} className="flex flex-col gap-1 text-sm text-fg-2 sm:text-xs">
                    {label}
                    <input className={inputClass} value={draft.overrides[key]} placeholder={fallback(key) || "—"} onChange={(e) => setOverride(key, e.target.value)} />
                  </label>
                ))
              )}
            </div>
            {otherTarget ? (
              <div className="flex flex-col gap-2 rounded-md bg-raised p-2.5 text-sm text-fg-2 sm:text-xs" data-testid="other-language">
                <p>
                  This pack practises {session.target_language}; {learner.name}'s current language is {profileTarget}. Each language keeps its own level, packs and History, so{" "}
                  {otherProfile ? `switch to ${learner.name}'s ${otherProfile.target_language} to practise it by default.` : `add ${session.target_language} as a language to practise it by default.`}
                </p>
                <div className="flex flex-wrap gap-2">
                  {otherProfile ? (
                    <Button onClick={() => switchTo(otherProfile.id)} data-testid="switch-to-language">
                      Switch to {otherProfile.target_language}
                    </Button>
                  ) : (
                    <Button onClick={() => void addTarget()} disabled={adding} data-testid="add-target-language">
                      {adding ? "Adding…" : `Add ${session.target_language}`}
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-fg-3 sm:text-xs">
                Changes apply to this pack. Save to make them {learner.name}'s defaults{profileTarget ? ` for ${profileTarget}` : ""}.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button
                onClick={() => void saveDefaults()}
                disabled={!dirty || saving || otherTarget}
                title={otherTarget ? `This pack is in another language than ${profileTarget}` : `Write these values to ${learner.name}'s profile and this language`}
              >
                {saving ? "Saving…" : "Save as my defaults"}
              </Button>
              <button
                type="button"
                disabled={!hasOverrides}
                className="text-sm text-fg-3 hover:text-fg-2 hover:underline disabled:opacity-50 disabled:hover:no-underline sm:text-xs"
                onClick={() => {
                  setSaveMessage(null);
                  onChange({ ...draft, overrides: emptyOverrides() });
                }}
              >
                Reset to defaults
              </button>
            </div>
            {saveMessage && (
              <p className={`text-sm sm:text-xs ${saveMessage.tone === "ok" ? "text-accent" : "text-err"}`} data-testid="profile-message">
                {saveMessage.text}
              </p>
            )}
            <LanguageNotes key={language.id} language={language} onSave={onSaveLanguageNotes} />
      </div>
    </details>
  );
}

/** The active language's goals and notes: prose the dojo master reads in
 *  the Learner block, per language (German goals aren't Chinese ones).
 *  Saved on their own, straight to the profile: unlike the pickers they
 *  have no per-pack override. Collapsed until opened. */
function LanguageNotes({ language, onSave }: { language: LanguageInfo; onSave: (values: { goals: string; notes: string }) => Promise<string | null> }) {
  const [goals, setGoals] = useState(language.goals);
  const [notes, setNotes] = useState(language.notes);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const dirty = goals !== language.goals || notes !== language.notes;
  const what = language.target_language || "this language";

  async function save() {
    setSaving(true);
    setMessage(null);
    const error = await onSave({ goals, notes });
    setSaving(false);
    setMessage(error ? { tone: "err", text: error } : { tone: "ok", text: `Saved ${what}'s goals and notes` });
  }

  return (
    <details className="border-t border-line pt-2" data-testid="language-notes">
      <summary className="cursor-pointer text-sm text-fg-2 select-none sm:text-xs">Goals and notes for {what}</summary>
      <div className="mt-2 flex flex-col gap-2.5">
        <label className="flex flex-col gap-1 text-sm text-fg-2 sm:text-xs">
          Goals
          <textarea className={inputClass} rows={2} maxLength={2000} value={goals} placeholder="What you want to be able to do" onChange={(e) => setGoals(e.target.value)} data-testid="language-goals" />
        </label>
        <label className="flex flex-col gap-1 text-sm text-fg-2 sm:text-xs">
          Notes for the dojo master
          <textarea className={inputClass} rows={2} maxLength={2000} value={notes} placeholder="How you like to be corrected, what to avoid" onChange={(e) => setNotes(e.target.value)} data-testid="language-notes-text" />
        </label>
        <div className="flex items-center gap-3">
          <Button onClick={() => void save()} disabled={!dirty || saving} data-testid="save-language-notes">
            {saving ? "Saving…" : "Save goals and notes"}
          </Button>
          {message && <span className={`text-sm sm:text-xs ${message.tone === "ok" ? "text-accent" : "text-err"}`}>{message.text}</span>}
        </div>
      </div>
    </details>
  );
}

/** A <select> whose shown value is always true: a value outside `options`
 *  (a profile entry languages.yaml doesn't list, or nothing at all) is
 *  prepended rather than snapped to the first option. "" shows as `emptyLabel`. */
function Picker({
  label,
  value,
  options,
  onChange,
  disabled = false,
  emptyLabel = "—",
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  disabled?: boolean;
  emptyLabel?: string;
}) {
  const shown = options.includes(value) ? options : [value, ...options];
  return (
    <label className="flex flex-col gap-1 text-sm text-fg-2 sm:text-xs">
      {label}
      <select className={inputClass} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {shown.map((o) => (
          <option key={o} value={o}>
            {o || emptyLabel}
          </option>
        ))}
      </select>
    </label>
  );
}
