import { flagFor } from "../../shared/flags";

/** A language's flag (ld-j09.1): the emoji of its locale's region, beside
 *  the language's name, never instead of it, so it is hidden from screen
 *  readers (the name already says it). Nothing for a locale with no
 *  country (web/shared/flags.ts). */
export function Flag({ locale, className = "" }: { locale: string | null | undefined; className?: string }) {
  const flag = flagFor(locale);
  if (!flag) return null;
  return (
    <span aria-hidden="true" className={`shrink-0 leading-none ${className}`} data-testid="flag">
      {flag}
    </span>
  );
}
