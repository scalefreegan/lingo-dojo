import fs from "node:fs";
import nodemailer from "nodemailer";
import { envFile, parseEnv } from "../../scripts/voice.mjs";

/* Each feedback note emailed to whoever runs this copy (ld-cf6), through
 * any SMTP server: Resend (host smtp.resend.com, user "resend", an API key
 * with sending access as the password) or Gmail (its address and an app
 * password). Off unless these are set (the shell's, else .env.local's):
 *
 *   LINGO_FEEDBACK_EMAIL_TO   where notes go
 *   LINGO_SMTP_USER           the SMTP login
 *   LINGO_SMTP_PASS           its password or API key (never logged)
 *   LINGO_MAIL_FROM           the sender, e.g. "Lingo Dojo <x@your.domain>"
 *                             (Resend: an address on a verified domain);
 *                             may be left out only when the login is itself
 *                             an address (Gmail)
 *
 * LINGO_SMTP_HOST / LINGO_SMTP_PORT default to smtp.gmail.com:465; any
 * other port must upgrade to TLS (requireTLS) or nothing is sent, so the
 * key never crosses the network in the clear. The note is
 * stored first; the mail goes after the reply, and a failure is a log line,
 * never the sender's problem: the admin's Feedback page still has it. */

export type FeedbackMail = { username: string; page: string; text: string; context: Record<string, unknown> | null; at: Date };
type Send = (mail: { to: string; subject: string; text: string }) => Promise<unknown>;

let configured: { to: string; send: Send } | null | undefined;

/** Tests: send through this (null: mail off); undefined goes back to the environment. */
export function configureFeedbackMail(c: { to: string; send: Send } | null | undefined): void {
  configured = c;
}

function fromEnv(): { to: string; send: Send } | null {
  let file: Record<string, string | undefined> = {};
  try {
    file = parseEnv(fs.readFileSync(envFile(), "utf8"));
  } catch {
    /* no .env.local: the shell's alone */
  }
  const get = (k: string) => (process.env[k] ?? file[k] ?? "").trim();
  const to = get("LINGO_FEEDBACK_EMAIL_TO");
  const user = get("LINGO_SMTP_USER");
  const pass = get("LINGO_SMTP_PASS").replace(/\s+/g, ""); // Google shows app passwords in groups of four
  const from = get("LINGO_MAIL_FROM") || (user.includes("@") ? `Lingo Dojo <${user}>` : "");
  if (!to || !user || !pass || !from) return null;
  const port = Number(get("LINGO_SMTP_PORT")) || 465;
  const transport = nodemailer.createTransport({ host: get("LINGO_SMTP_HOST") || "smtp.gmail.com", port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass } });
  return { to, send: (m) => transport.sendMail({ from, ...m }) };
}

/** Mail is set up (read once per server). */
function mailer(): { to: string; send: Send } | null {
  if (configured === undefined) configured = fromEnv();
  return configured;
}

/** The message: the note, then what the app was doing. Pure, for tests. */
export function feedbackMessage(n: FeedbackMail): { subject: string; text: string } {
  const first = n.text.split("\n")[0].slice(0, 60);
  return {
    subject: `Lingo Dojo feedback from ${n.username}${n.page ? ` (${n.page})` : ""}: ${first}${n.text.length > first.length ? "…" : ""}`,
    text: [
      `From: ${n.username}`,
      `Page: ${n.page || "(not known)"}`,
      `Sent: ${n.at.toISOString()}`,
      "",
      n.text,
      "",
      n.context ? `App state when sent:\n${JSON.stringify(n.context, null, 2)}` : "No app state attached.",
      "",
      "Also on the admin menu's Feedback page.",
    ].join("\n"),
  };
}

/** Emails the note if mail is set up; never throws, never waits the reply. */
export function mailFeedback(n: FeedbackMail): Promise<void> {
  const m = mailer();
  if (!m) return Promise.resolve();
  return m.send({ to: m.to, ...feedbackMessage(n) }).then(
    () => undefined,
    (e: unknown) => {
      // The error's own text only: never the password or the note.
      console.warn("[lingo-dojo] feedback: the email didn't go:", String((e as { code?: unknown })?.code ?? (e as Error)?.message ?? e).slice(0, 200));
    },
  );
}
