import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ROMAN_MODES, romanFor } from "../../shared/roman.ts";
import { useRomanMode, useScript } from "../script/ruby.tsx";
import { scriptFor } from "../script/script.ts";

/* Roman spelling in React (ld-o7tv): the line under a phrase, the Readings
 * switch of the languages that have one, and the way to the sound guide. */

const SoundGuide = lazy(() => import("./SoundGuide.tsx"));

/** Opens the sound guide; `focus` is a spelling whose sounds come first,
 *  `term` what it spells. */
export function SoundsButton({ locale, focus, term }: { locale: string | null | undefined; focus?: string; term?: string }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  // Focus comes back once the dialog is gone: while it is open the page
  // behind it is inert and can't take it.
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !open) opener.current?.focus();
    was.current = open;
  }, [open]);
  if (!locale || (!romanFor(locale) && scriptFor(locale)?.id !== "zh")) return null;
  return (
    <>
      <button
        ref={opener}
        type="button"
        className="rounded-full border border-line px-2.5 py-0.5 text-sm text-fg-2 hover:bg-raised sm:text-xs"
        aria-haspopup="dialog"
        aria-label={focus ? `How to say ${focus}: its sounds` : "Sound guide"}
        title={focus ? "What these letters sound like" : "What the letters and marks sound like"}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        data-testid="sounds-open"
      >
        Sounds
      </button>
      {open && (
        <Suspense fallback={null}>
          <SoundGuide
            locale={locale}
            focus={focus}
            term={term}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}

/** A phrase's Roman spelling on its own line; nothing where there is none
 *  or the learner turned readings off. */
export function RomanLine({ reading, locale, className = "" }: { reading: string | null | undefined; locale: string | null | undefined; className?: string }) {
  const mode = useRomanMode(locale);
  if (mode === "off" || !reading) return null;
  return (
    <span className={`block text-fg-2 italic ${className}`} dir="ltr" data-testid="roman">
      {reading}
    </span>
  );
}

const NOTE = "The dojo master writes the Roman spelling, and it can occasionally be wrong.";

/** Off / Phrases / Everywhere, in the Readings switch's place. */
export function RomanToggle({ locale, className = "" }: { locale: string; className?: string }) {
  const { setMode } = useScript();
  const mode = useRomanMode(locale);
  return (
    <div role="group" aria-label="Roman spelling" className={`flex flex-wrap items-center gap-1 ${className}`} data-testid="roman-toggle">
      <span className="text-sm text-fg-3 sm:text-xs" aria-hidden="true" title={NOTE}>
        Readings
      </span>
      <span className="sr-only">{NOTE}</span>
      {ROMAN_MODES.map(({ mode: m, label }) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          className={`rounded-full border px-2.5 py-0.5 text-sm sm:text-xs ${mode === m ? "border-accent bg-accent-soft text-accent" : "border-line text-fg-2 hover:bg-raised"}`}
          onClick={() => setMode(m)}
        >
          {label}
        </button>
      ))}
      <SoundsButton locale={locale} />
    </div>
  );
}
