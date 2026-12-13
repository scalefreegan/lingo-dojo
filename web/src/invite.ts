/* An invite link (ld-f85.3): `#/join/<token>`. The token is taken off the
 * address at once (it is a key: no history entry, no screenshot) and held in
 * this tab's sessionStorage, so it survives Google's popup and a password
 * login, until it is used or let go. */

const KEY = "ld-invite";
const LINK = /^#\/join\/([A-Za-z0-9_-]{43})$/;

/** Take a link's token off the address into the tab's store. */
export function takeInviteFromAddress(): void {
  const m = LINK.exec(window.location.hash);
  if (!m) return;
  try {
    sessionStorage.setItem(KEY, m[1]);
  } catch {
    /* private mode: the invite is lost, the page still works */
  }
  history.replaceState(null, "", window.location.pathname + window.location.search);
}

export function heldInvite(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function dropInvite(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing held */
  }
}

/** The link an owner shares: this page's address with the token. */
export function inviteLink(token: string): string {
  return `${window.location.origin}${window.location.pathname}#/join/${token}`;
}
