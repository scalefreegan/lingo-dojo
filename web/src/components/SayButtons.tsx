import { useSay } from "../say";

/** ▶ (and Slow) for one phrase: nothing plays until pressed. */
export function SayButtons({ text, locale, slow = false }: { text: string; locale: string | null | undefined; slow?: boolean }) {
  const { say, busy, error } = useSay();
  if (!locale) return null;
  const btn = "grid min-h-7 min-w-7 shrink-0 place-items-center rounded-full border border-line text-xs text-fg-2 hover:bg-raised hover:text-fg data-[playing]:border-accent data-[playing]:text-accent";
  const play = (e: { stopPropagation: () => void }, pace: "natural" | "careful") => {
    e.stopPropagation();
    void say(text, locale, pace);
  };
  return (
    <span className="inline-flex shrink-0 items-center gap-1" data-testid="say">
      <button type="button" className={btn} aria-label={`Hear ${text}`} title="Hear it" data-playing={busy === `natural:${text}` || undefined} onClick={(e) => play(e, "natural")}>
        <span aria-hidden="true">▶</span>
      </button>
      {slow && (
        <button type="button" className={`${btn} px-2`} aria-label={`Hear ${text} slowly`} title="Hear it slowly" data-playing={busy === `careful:${text}` || undefined} onClick={(e) => play(e, "careful")}>
          Slow
        </button>
      )}
      {error && (
        <span role="alert" className="text-xs text-err" title={error}>
          Couldn't play it
        </span>
      )}
    </span>
  );
}
