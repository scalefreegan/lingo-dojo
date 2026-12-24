import { useEffect, useRef, useState } from "react";
import { hearOffers, type HearWhat } from "../hearBack";

/** The buttons under a learner's own line: their recording (▶ Me), the
 *  narrator saying what was heard (▶ Heard, Slow), and one after the other
 *  (Both). A line with no recording of its own (typed, tapped, edited) says
 *  "Hear it": nothing was heard. Nothing plays until pressed. */
export function HearBack({ said, direct, recorded, kids, onHear }: { said: string; direct: boolean; recorded: boolean; kids: boolean; onHear: (what: HearWhat, say: string | null) => Promise<void> }) {
  const [busy, setBusy] = useState<HearWhat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const press = useRef(0);
  useEffect(() => {
    const presses = press;
    return () => {
      presses.current = -1;
    };
  }, []);
  const { me, say, both } = hearOffers({ said, direct, recorded });
  if (!me && !say) return null;
  const play = async (what: HearWhat) => {
    const mine = ++press.current;
    setError(null);
    setBusy(what);
    try {
      await onHear(what, say);
    } catch (e) {
      if (mine === press.current) setError(String((e as Error)?.message || e));
    } finally {
      if (mine === press.current) setBusy(null);
    }
  };
  // Each name begins with the words on the button, so "click Both" works for
  // voice control.
  const button = (what: HearWhat, text: string, does: string) => {
    const label = `${text.replace("▶ ", "")}: ${does}`;
    return (
    <button
      type="button"
      className="min-h-7 rounded-full border border-line px-2.5 text-xs text-fg-2 hover:bg-raised hover:text-fg data-[playing]:border-accent data-[playing]:text-accent"
      aria-label={label}
      title={label}
      data-playing={busy === what || undefined}
      data-testid={`hear-${what}`}
      onClick={() => void play(what)}
    >
      {text}
    </button>
    );
  };
  const voice = kids ? "Mochi" : "the narrator";
  return (
    <div className="flex flex-wrap items-center justify-end gap-1" role="group" aria-label="Hear this line" data-testid="hear-back">
      {me && button("me", kids ? "▶ Hear me" : "▶ Me", "my recording")}
      {say && button("heard", kids ? "▶ Hear Mochi" : me ? "▶ Heard" : "▶ Hear it", me ? `${voice} says what was heard, ${say}` : `${voice} says ${say}`)}
      {say && button("slow", "Slow", `${voice} says it slowly, ${say}`)}
      {both && button("both", "Both", `my recording, then ${voice}`)}
      {error && (
        <span role="alert" className="text-xs text-err" title={error}>
          Couldn't play it
        </span>
      )}
    </div>
  );
}
