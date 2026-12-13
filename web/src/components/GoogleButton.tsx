import { useEffect, useRef } from "react";
import { ApiError, googleNonce, googleSignIn } from "../api";
import type { MeReply } from "../types";

// Google's own "Sign in with Google" button on the login screen (ld-f85.2,
// docs/DATA.md §Auth "Google sign-in"), drawn by Google Identity Services in
// a popup, as in Schoolhouse Arcade's SignIn.tsx. Its script is fetched only
// when this screen shows. The nonce comes from our server (which keeps it in
// an httpOnly cookie) and Google signs it into the ID token, so the server
// can tell the token was made for this browser. No One Tap and no automatic
// sign-in: after Log out, the grown-up chooses again.

interface GoogleId {
  initialize: (o: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
  cancel: () => void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let gsi: Promise<GoogleId> | null = null;

/** Google's sign-in script, once per page. */
function loadGoogle(): Promise<GoogleId> {
  gsi ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => {
      if (window.google) return resolve(window.google.accounts.id);
      gsi = null;
      reject(new Error("Google's sign-in did not load."));
    };
    s.onerror = () => {
      gsi = null;
      reject(new Error("Google's sign-in did not load. Check the connection and try again."));
    };
    document.head.append(s);
  });
  return gsi;
}

// The server keeps one nonce per browser (its cookie), so the page asks for
// one once and every mount of the button uses it (StrictMode mounts twice;
// a second fetch would replace the cookie under the first button). A sign-in
// try uses it up; the next mount asks again.
let nonceAsked: Promise<string> | null = null;
let nonceAt = 0;
/** The server's cookie lasts 10 minutes and the login screen redraws the
 *  button 9 minutes after each draw (AccountScreen): a nonce older than 8
 *  is asked for again then, never kept past the redraw by a few ms. */
const NONCE_FRESH_MS = 8 * 60 * 1000;
function pageNonce(): Promise<string> {
  if (nonceAsked && Date.now() - nonceAt > NONCE_FRESH_MS) nonceAsked = null;
  if (!nonceAsked) nonceAt = Date.now();
  nonceAsked ??= googleNonce().then(
    (r) => r.nonce,
    (e: unknown) => {
      nonceAsked = null;
      throw e;
    },
  );
  return nonceAsked;
}

const message = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : String(e));

/** `onError(why, tried)`: `tried` is a sign-in that failed (its nonce is
 *  used up, so the parent draws a fresh button); a button that couldn't load
 *  isn't retried by itself (no loop when Google or the server is out of reach). */
export default function GoogleButton({
  clientId,
  onDone,
  onError,
  send = googleSignIn,
  text = "signin_with",
}: {
  clientId: string;
  onDone: (me: MeReply) => void;
  onError: (why: string, tried: boolean) => void;
  /** What the credential is for: a sign-in by default; the account menu's
   *  first password sends it with the password instead. */
  send?: (credential: string) => Promise<MeReply>;
  text?: "signin_with" | "continue_with";
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [id, nonce] = await Promise.all([loadGoogle(), pageNonce()]);
        if (!live || !box.current) return;
        id.initialize({
          client_id: clientId,
          nonce,
          ux_mode: "popup",
          auto_select: false,
          itp_support: true,
          callback: async (r: { credential?: string }) => {
            if (!r.credential) return onError("Google didn't sign you in.", false);
            nonceAsked = null; // this try uses it up, whatever the answer
            try {
              onDone(await send(r.credential));
            } catch (e) {
              onError(message(e), true);
            }
          },
        });
        id.renderButton(box.current, { type: "standard", theme: "outline", size: "large", shape: "rectangular", text, width: Math.min(320, box.current.clientWidth || 320) });
      } catch (e) {
        if (live) onError(message(e), false);
      }
    })();
    return () => {
      live = false;
      window.google?.accounts.id.cancel();
    };
  }, [clientId, onDone, onError, send, text]);
  // Google draws its own button inside; the box keeps the space while it loads.
  return <div ref={box} className="flex min-h-11 items-center justify-center" data-testid="google-button" />;
}
