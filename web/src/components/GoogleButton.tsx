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
    s.onload = () => (window.google ? resolve(window.google.accounts.id) : reject(new Error("Google's sign-in did not load.")));
    s.onerror = () => {
      gsi = null;
      reject(new Error("Google's sign-in did not load. Check the connection and try again."));
    };
    document.head.append(s);
  });
  return gsi;
}

const message = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : String(e));

export default function GoogleButton({ clientId, onDone, onError }: { clientId: string; onDone: (me: MeReply) => void; onError: (why: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [id, { nonce }] = await Promise.all([loadGoogle(), googleNonce()]);
        if (!live || !box.current) return;
        id.initialize({
          client_id: clientId,
          nonce,
          ux_mode: "popup",
          auto_select: false,
          itp_support: true,
          callback: async (r: { credential?: string }) => {
            if (!r.credential) return onError("Google didn't sign you in.");
            try {
              onDone(await googleSignIn(r.credential));
            } catch (e) {
              onError(message(e));
            }
          },
        });
        id.renderButton(box.current, { type: "standard", theme: "outline", size: "large", shape: "rectangular", text: "signin_with", width: Math.min(320, box.current.clientWidth || 320) });
      } catch (e) {
        if (live) onError(message(e));
      }
    })();
    return () => {
      live = false;
      window.google?.accounts.id.cancel();
    };
  }, [clientId, onDone, onError]);
  // Google draws its own button inside; the box keeps the space while it loads.
  return <div ref={box} className="flex min-h-11 items-center justify-center" data-testid="google-button" />;
}
