// A language's flag (ld-j09.1): the emoji flag of its locale's region, so
// Mexican Spanish (es-MX) shows 🇲🇽 and Castilian (es-ES) 🇪🇸. An emoji flag
// is two regional-indicator letters, the region's ISO 3166-1 code; the
// system's emoji font draws it, so there are no image assets.
//
// No region, or one that isn't a country, gives "" rather than a wrong
// flag: es-419 (Latin America, a UN M.49 number), zh-Hant (a script, no
// region), and the codes ISO keeps for private use (AA, QM–QZ, XA–XZ, ZZ).
// The flag is decoration beside the language's name, never instead of it.
//
// Erasable TypeScript only, like the rest of web/shared: node --test
// imports it as is.

const A = 0x1f1e6; // REGIONAL INDICATOR SYMBOL LETTER A

/** ISO 3166-1's user-assigned codes: no country, no flag. */
const PRIVATE = /^(AA|Q[M-Z]|X[A-Z]|ZZ)$/;

/** The region of a BCP-47 locale ("es-MX" → "MX", "zh-Hant-TW" → "TW"), or
 *  "" when it names none: a two-letter subtag after the language and an
 *  optional four-letter script. */
export function regionOf(locale: unknown): string {
  const parts = String(locale ?? "").trim().split(/[-_]/);
  if (!/^[A-Za-z]{2,3}$/.test(parts[0] ?? "")) return "";
  let i = 1;
  if (/^[A-Za-z]{4}$/.test(parts[i] ?? "")) i++;
  const region = parts[i] ?? "";
  return /^[A-Za-z]{2}$/.test(region) ? region.toUpperCase() : "";
}

/** The emoji flag of a locale's region ("es-MX" → "🇲🇽"), "" for none. */
export function flagFor(locale: unknown): string {
  const region = regionOf(locale);
  if (!region || PRIVATE.test(region)) return "";
  return String.fromCodePoint(...[...region].map((c) => A + c.charCodeAt(0) - 65));
}
