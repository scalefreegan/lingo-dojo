import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ScriptContext, type CharContext, type ScriptState } from "../script/ruby.tsx";
import type { RomanMode } from "../../shared/roman.ts";
import type { RubyMode } from "../script/script.ts";
import { keepPref, readPref } from "../prefs";
import { readTextSize, textScale, type TextSize } from "../textSize";

// The card brings Hanzi Writer and the character data: its own chunk,
// fetched the first time a character is tapped.
const CharCard = lazy(() => import("./CharCard.tsx"));

/** Reading aids for one language profile (App keys it by the profile, so
 *  a switch starts from that profile's own choice): the Off / Pinyin /
 *  Zhuyin choice and the text size, remembered for it (src/prefs.ts), and
 *  the one character card. */
export default function ScriptProvider({ languageId, kids, children }: { languageId: string; kids: boolean; children: ReactNode }) {
  const [stored, setStored] = useState<string | null>(() => readPref(languageId, "ruby"));
  const [textSize, setSize] = useState<TextSize>(() => readTextSize(readPref(languageId, "text-size")));
  const [hintsSize, setHSize] = useState<TextSize>(() => readTextSize(readPref(languageId, "hints-size")));
  const [card, setCard] = useState<{ ch: string; locale: string; from?: CharContext } | null>(null);
  // Where focus was when the card opened: it goes back there on close.
  const opener = useRef<HTMLElement | null>(null);

  const setMode = useCallback(
    (mode: RubyMode | RomanMode) => {
      setStored(mode);
      keepPref(languageId, "ruby", mode);
    },
    [languageId],
  );
  const setTextSize = useCallback(
    (size: TextSize) => {
      setSize(size);
      keepPref(languageId, "text-size", size);
    },
    [languageId],
  );
  const setHintsSize = useCallback(
    (size: TextSize) => {
      setHSize(size);
      keepPref(languageId, "hints-size", size);
    },
    [languageId],
  );
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--hints-scale", String(textScale(hintsSize)));
    return () => {
      root.removeProperty("--hints-scale");
    };
  }, [hintsSize]);
  // The size is a CSS variable on the page, read by every `.ld-target`
  // (index.css): one choice reaches every line without passing it down.
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--target-scale", String(textScale(textSize)));
    return () => {
      root.removeProperty("--target-scale");
    };
  }, [textSize]);
  // Stable, so opening the card doesn't re-render every transcript line
  // that reads the context. A character tapped inside the open card keeps
  // the first opener.
  const openChar = useCallback((ch: string, locale: string, from?: CharContext) => {
    const active = document.activeElement;
    if (!opener.current && active instanceof HTMLElement && !active.closest("dialog")) opener.current = active;
    setCard({ ch, locale, from });
  }, []);
  const close = useCallback(() => setCard(null), []);
  // Focus goes back once the dialog is gone: while it is still open (modal)
  // the page behind it is inert and can't take focus.
  useEffect(() => {
    if (card || !opener.current) return;
    opener.current.focus();
    opener.current = null;
  }, [card]);

  const value = useMemo<ScriptState>(() => ({ stored, setMode, textSize, setTextSize, hintsSize, setHintsSize, kids, openChar, languageId }),
    [stored, setMode, textSize, setTextSize, hintsSize, setHintsSize, kids, openChar, languageId],
  );
  return (
    <ScriptContext.Provider value={value}>
      {children}
      {card && (
        <Suspense fallback={null}>
          <CharCard ch={card.ch} locale={card.locale} from={card.from} onClose={close} />
        </Suspense>
      )}
    </ScriptContext.Provider>
  );
}
