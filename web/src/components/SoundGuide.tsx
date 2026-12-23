import { Fragment, useContext, useEffect, useRef, useState } from "react";
import { romanFor } from "../../shared/roman.ts";
import { ROMAN_SOUNDS, soundsIn, type Sound, type SoundSet, type Word } from "../script/roman-sounds.ts";
import { useScript, useZhReader } from "../script/ruby.tsx";
import { scriptFor } from "../script/script.ts";
import { HoldMicContext, useSay } from "../say";
import SoundChart from "./SoundChart.tsx";
import { Button } from "./ui";

/* The sound guide (ld-o7tv, docs/VOICE.md §Sound guide): what the letters and
 * marks of a language's Roman spelling stand for, each in a word to hear, and
 * an ear trainer on words one sound apart. Mandarin opens its own chart of
 * zhuyin, pinyin and tones. A modal dialog of its own chunk; `focus` is a
 * spelling just looked up, whose sounds come first. */

function Native({ text, locale, className = "" }: { text: string; locale: string; className?: string }) {
  return (
    <bdi lang={locale} dir={romanFor(locale)?.rtl ? "rtl" : "ltr"} className={className}>
      {text}
    </bdi>
  );
}

type Say = ReturnType<typeof useSay>;

function WordButton({ word, locale, say }: { word: Word; locale: string; say: Say }) {
  return (
    <button
      type="button"
      className="inline-flex min-h-8 items-center gap-2 rounded-full border border-line px-3 py-1 text-left text-sm hover:bg-raised data-[playing]:border-accent"
      aria-label={`Hear ${word.roman}, ${word.meaning}`}
      data-playing={say.busy === `natural:${word.text}` || undefined}
      onClick={() => void say.say(word.text, locale)}
    >
      <span aria-hidden="true" className="text-xs text-fg-3">▶</span>
      <Native text={word.text} locale={locale} className="font-medium text-accent" />
      <span className="text-fg">{word.roman}</span>
      <span className="text-fg-3">{word.meaning}</span>
    </button>
  );
}

function SoundList({ sounds, locale, say }: { sounds: Sound[]; locale: string; say: Say }) {
  return (
    <ul className="flex flex-col divide-y divide-line">
      {sounds.map((x) => (
        <li key={`${x.roman}:${x.native}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <span className="w-10 shrink-0 text-xl font-medium text-fg">{x.roman}</span>
          <Native text={x.native} locale={locale} className="w-14 shrink-0 text-lg text-accent" />
          <span className="min-w-48 flex-1 text-sm text-fg-2">{x.how}</span>
          <WordButton word={x.word} locale={locale} say={say} />
        </li>
      ))}
    </ul>
  );
}

const pick = (n: number, not = -1) => {
  const i = Math.floor(Math.random() * (not >= 0 && n > 1 ? n - 1 : n));
  return not >= 0 && n > 1 && i >= not ? i + 1 : i;
};

/** One of two words is said; which was it? Nothing is stored or scored. */
function EarTrainer({ pairs, locale, say }: { pairs: SoundSet["pairs"]; locale: string; say: Say }) {
  const [q, setQ] = useState<{ pair: number; word: number } | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);
  const ask = () => {
    const pair = pick(pairs.length, q?.pair);
    const word = pick(2);
    setQ({ pair, word });
    setAnswer(null);
    void say.say(pairs[pair].words[word].text, locale);
  };
  const p = q && pairs[q.pair];
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-line p-3" data-testid="ear-trainer">
      <h3 className="text-sm font-medium text-fg">Train your ear</h3>
      <p className="text-sm text-fg-3">You hear one of two words that differ by a single sound. Which was it?</p>
      {q && p ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-fg-2">{p.about}</span>
            <Button onClick={() => void say.say(p.words[q.word].text, locale)}>▶ Again</Button>
            <Button onClick={() => void say.say(p.words[q.word].text, locale, "careful")}>Slow</Button>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Which word did you hear?">
            {p.words.map((x, i) => (
              <button
                key={x.text}
                type="button"
                className={`flex min-w-32 flex-col items-start rounded-xl border px-3 py-2 text-left ${answer !== null && i === q.word ? "border-accent bg-accent-soft" : "border-line hover:bg-raised"}`}
                onClick={() => (answer === null ? setAnswer(i) : void say.say(x.text, locale))}
              >
                <span className="text-lg text-fg">
                  {answer !== null && i === q.word ? "✓ " : ""}
                  {x.roman}
                </span>
                <span className="text-sm text-fg-3">
                  <Native text={x.text} locale={locale} /> {x.meaning}
                </span>
              </button>
            ))}
          </div>
          <p role="status" className="text-sm text-fg-2">
            {answer !== null && (answer === q.word ? "Yes, that was it." : `It was ${p.words[q.word].roman}. Tap each one to compare them.`)}
          </p>
          <div>{answer !== null && <Button onClick={ask}>Next</Button>}</div>
        </>
      ) : (
        <div>
          <Button onClick={ask}>Start</Button>
        </div>
      )}
    </section>
  );
}

export default function SoundGuide({ locale, focus, term, onClose }: { locale: string; focus?: string; term?: string; onClose: () => void }) {
  const { kids } = useScript();
  const say = useSay();
  const zhHere = scriptFor(locale)?.id === "zh";
  const zh = useZhReader(zhHere);
  const roman = romanFor(locale);
  const set = roman && ROMAN_SOUNDS[roman.lang];
  const mine = roman && focus && term ? soundsIn(roman.lang, focus, term) : [];
  const holdMic = useContext(HoldMicContext);
  useEffect(() => holdMic?.(), [holdMic]);
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      // Nothing behind it takes a key: Space is Go's talk key.
      data-over-app
      aria-labelledby="sound-guide-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(100vw-2rem,46rem)] cursor-auto overflow-y-auto rounded-2xl border border-line bg-panel p-0 text-left font-normal text-fg shadow-xl backdrop:bg-black/40"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === dialog.current;
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === dialog.current && pressedBackdrop.current) onClose();
      }}
      data-testid="sound-guide"
    >
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 id="sound-guide-title" className="font-[family-name:var(--font-display)] text-lg">
            Sound guide
          </h2>
          <Button onClick={onClose}>Close</Button>
        </div>
        {say.error && (
          <p role="alert" className="text-sm text-err">
            {say.error}
          </p>
        )}
        {zhHere && <SoundChart locale={locale} kids={kids} sound={{ play: (t) => say.say(t, locale), busy: say.busy?.replace(/^natural:/, "") ?? null, error: null }} toScript={(t) => (zh ? zh.inScript(t, locale) : t)} />}
        {set && (
          <>
            <p className="text-sm text-fg-2">
              What the Roman spelling's letters and marks stand for. Tap a word to hear its sound. {set.note}
            </p>
            {mine.length > 0 && (
              <section className="rounded-xl bg-raised px-3 py-2" data-testid="sound-guide-focus">
                <h3 className="text-sm font-medium text-fg">In “{focus}”</h3>
                <SoundList sounds={mine} locale={locale} say={say} />
              </section>
            )}
            <EarTrainer pairs={set.pairs} locale={locale} say={say} />
            {set.groups.map((g) => (
              <Fragment key={g.title}>
                <section>
                  <h3 className="text-sm font-medium text-fg">{g.title}</h3>
                  {g.note && <p className="text-sm text-fg-3">{g.note}</p>}
                  <SoundList sounds={g.sounds} locale={locale} say={say} />
                </section>
              </Fragment>
            ))}
          </>
        )}
      </div>
    </dialog>
  );
}
