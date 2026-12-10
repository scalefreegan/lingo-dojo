<h1 align="center">Lingo Dojo</h1>

<p align="center"><b>Spoken language practice with a voice dojo master.</b></p>

<p align="center">Play a scene out loud with native voices, get your tones and pronunciation checked, then drill what you met: flashcards, listening, a picture word game, and Mandarin characters you can trace.</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?style=flat-square">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square">
  <img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-646cff?style=flat-square">
  <img alt="Tailwind 4" src="https://img.shields.io/badge/Tailwind-4-38bdf8?style=flat-square">
  <img alt="Status: early WIP" src="https://img.shields.io/badge/status-early%20WIP-orange?style=flat-square">
</p>

<p align="center">
  <img src="docs/hero.png" alt="Lingo Dojo: a spoken scene, a tone check, a traced Mandarin character, the picture word game, and the dojo master" width="800">
</p>
<p align="center"><sub><i>Speak a scene, check your tones, trace the characters, play the pictures.</i></sub></p>

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/home.png" alt="Home screen" width="100%">
      <br><sub><i>Home: the scene up next, its length, and Practice.</i></sub>
      <h3>One press into a scene</h3>
      The app opens on Home: who is practising, in which language, and two cards. Pick how long you have, press <b>Start the scene</b>, and the dojo master paces the session for it. The length can be changed while the scene is going.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/dojo-session.png" alt="Spoken practice in the app" width="100%">
      <br><sub><i>A live scene: the warm-up under way, the session plan on the left.</i></sub>
      <h3>Spoken scenes with native voices</h3>
      The dojo master and each character speak in their own native voice. You answer with push-to-talk or by typing; tap any word for its meaning. Voices and speech-to-text use ElevenLabs or Azure keys (<a href="docs/VOICE.md">setup</a>).
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/tone-check.png" alt="Tone check on a Mandarin character" width="100%">
      <br><sub><i>Tone check: what was heard against the textbook shape.</i></sub>
      <h3>Tone and pronunciation checks</h3>
      Say a Mandarin word and see each syllable's tone drawn against the textbook shape, or compare your whole take with the model voice on one time axis. Checks run on the character card, in Practice's speak-it drill, and quietly on your lines during a scene, where the dojo master coaches one miss at a time. Other languages get word-level checks through Azure (<a href="docs/VOICE.md">details</a>).
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/character-tracing.png" alt="Tracing a Mandarin character stroke by stroke" width="100%">
      <br><sub><i>Character card: tracing 好, two strokes in.</i></sub>
      <h3>Draw Mandarin characters</h3>
      Tap any character for its card: stroke order you can replay or trace yourself stroke by stroke, with a hint after a few misses. Also its readings in pinyin and zhuyin (tap a sound to hear it), meaning, radical, and your phrases that use it. Stroke data is bundled, so it works offline.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/practice-modes.png" alt="Practice modes" width="100%">
      <br><sub><i>Practice: six drills over your own phrases.</i></sub>
      <h3>Practice what you know</h3>
      Flashcards, listening, speak it, fill the gap, pictures, or a mix: spaced-repetition drills (FSRS) built from the phrases your scenes left in your bank. Fill-the-gap sentences come from your own session lines.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/picture-game.png" alt="Picture word game" width="100%">
      <br><sub><i>Pictures: hear a word, pick its picture.</i></sub>
      <h3>A picture word game</h3>
      Hear a word and tap its picture, with no reading needed. It is the whole Practice tab for a kids learner and a mode for adults. Pictures are drawn ahead of play in one consistent style, from a shared stock set and from each learner's own words.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/phrase-bank.png" alt="Phrase bank with pinyin" width="100%">
      <br><sub><i>Phrase bank: every word met, with pinyin and mastery.</i></sub>
      <h3>A phrase bank that fills itself</h3>
      Every word the dojo master explains lands in that language's bank, with the line it came from. After a scene, a recap adds what you kept and what was corrected. The next scene brings due phrases back.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/progress.png" alt="Progress and belts" width="100%">
      <br><sub><i>Progress: streak, words known, a belt per language.</i></sub>
      <h3>Progress and belts</h3>
      Words known, sessions, minutes talking and a streak, counted from what you actually did, with a belt per language from white to black. Kids earn stickers instead, placed on a build or saved for a prize a grown-up hands over.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/pack-assembly.png" alt="Composable prompt packs" width="100%">
      <br><sub><i>Customize: one card per slot, units picked per slot.</i></sub>
      <h3>Composable prompt packs</h3>
      A scene is a pack: lesson units chosen per slot (opening, narrator, character, warm-up, style, corrections, closing) and assembled into one markdown prompt. <code>content/schema.yaml</code> sets the slot order and whether each is pick-one or pick-any.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/scenario-picker.png" alt="Scenario-driven" width="100%">
      <br><sub><i>Scene: collections, category filters, search.</i></sub>
      <h3>Scenario-driven</h3>
      Pick a scenario ("tasting mezcal at a palenque outside Santiago Matatlán"), write a quick one, or let a random scene be drawn from a pool. Play a scene again and it builds on your last attempt. The seed library is Mexican Spanish with Oaxaca settings, plus First steps drills for absolute beginners.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/kids-library.png" alt="Adult and kids libraries" width="100%">
      <br><sub><i>Kids mode: its own scenes, slots and level scale.</i></sub>
      <h3>Adult and kids libraries</h3>
      Adult mode is CEFR-level conversation practice. Kids mode is story, play and short sessions for a child who does not read yet, with its own slots, frame, profile and packs. One login can hold several learners, each with several languages.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/agent-drawer.png" alt="An agent that edits the library" width="100%">
      <br><sub><i>Agent drawer: a new warm-up unit added and committed.</i></sub>
      <h3>An agent that edits the library</h3>
      The chat drawer runs a headless Claude that can read the repo but only write under <code>content/</code>. Every edit is a git commit, so you can revert. It uses your Claude Code login, no API key. It can also read, never change, the active learner's phrase bank and past sessions, so "write a scenario that drills what I keep missing" works.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/picture-library.png" alt="Picture library" width="100%">
      <br><sub><i>Picture library: your words' pictures and the shared set.</i></sub>
      <h3>A shared picture library</h3>
      Browse the pictures behind the word game: your own words' drawings and the shared set every learner's words can use. Redraw one with a note, or report a shared picture that is wrong.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/assembled-prompt.png" alt="Bring your own voice agent" width="100%">
      <br><sub><i>Go: the assembled prompt, ready to copy or export.</i></sub>
      <h3>Bring your own voice agent</h3>
      Prefer another voice app? Copy the assembled prompt, export it to <code>exports/&lt;id&gt;.md</code>, or save the pack to your Library to reopen it later.
    </td>
  </tr>
</table>

## How it works

The library is text files: units, scenarios and seed packs are markdown and YAML under `content/`, with git as the history. Personal data (logins, learners, each learner's saved packs, session history and phrase bank, settings) is in Postgres: see docs/DATA.md. The UI is one card per slot from `content/schema.yaml`; units marked `default: true` start selected. `scripts/assemble.mjs` turns a pack into the final prompt, filling placeholders such as `{{learner_name}}` and `{{target_language}}`.  Authoring details are below.

## Get started

```sh
npm install && npm --prefix web install   # once
npm run db:setup                          # once, and after pulling new migrations
npm run dev                               # http://localhost:38400
```

`db:setup` needs a local Postgres (`brew install postgresql@17 && brew services
start postgresql@17`). It creates the `lingo_dojo` database (or the one
`DATABASE_URL` in `.env.local` names) and applies the migrations. Logins, learners,
saved packs, session history, the phrase bank and practice all live there
(docs/DATA.md). The dev server won't start until it is set up.

Or build the Dock app once and launch it by icon (see `macos/README.md`; the first
launch asks for Documents access for "Lingo Dojo Server"):

```sh
./macos/build-app.sh
open -a "Lingo Dojo"
```

The embedded agent uses your Claude Code login. No Anthropic API key is involved.
Spoken practice needs an ElevenLabs or Azure Speech key in a gitignored `.env.local`
(see [`docs/VOICE.md`](docs/VOICE.md)); the prompt builder works without one.
The kids word game draws its pictures with a Black Forest Labs key (`BFL_API_KEY`,
about $0.008 a picture), or an OpenAI key (`OPENAI_API_KEY`) when that is the only
one; `npm run pictures:stock` draws the shared stock set once
([`docs/DATA.md`](docs/DATA.md) §Kids word game).

### Serving on your tailnet

To use the app from your phone or another computer, serve it to your private
tailnet with Tailscale. The dev server still listens on localhost only;
`tailscale serve` terminates HTTPS and proxies to it.

1. Put your machine's tailnet name in the gitignored `.env.local` (or the shell
   that starts the server), then restart `npm run dev`:
   `LINGO_PUBLIC_HOST=<mac>.<tailnet>.ts.net`. A comma-separated list works;
   anything that isn't a plain hostname is ignored with a warning at startup.
   Unset, only localhost is accepted.
2. Run `tailscale serve --bg --https=38400 http://localhost:38400` once: the
   app is then at `https://<mac>.<tailnet>.ts.net:38400`, on its own port so
   other apps on the same Mac can have theirs (`--https=443` puts it at the
   bare name instead). Keep the `http://localhost` form: on this setup the dev
   server listens on `localhost` (IPv6 `::1` only), and a bare port
   (`tailscale serve 38400`) is turned into `http://127.0.0.1:38400`, which
   nothing answers (a 502). It prints the `https://` URL; check with
   `tailscale serve status`, turn off with `tailscale serve --https=38400 off`.
3. Create the first account on the Mac itself (`http://localhost:38400`): the
   first-run screen refuses requests that came through the proxy, so no other
   device on the tailnet can claim a fresh install. Then log in from any device.

Notes: the microphone only works on the HTTPS name, not on a plain IP or `http`.
Do not use `tailscale funnel`: it would put the app on the public internet. The
Mac must stay awake, with the server running. The login cookie is not port-scoped,
so any other app served on the same hostname, on any port, is sent it; serve only
apps you trust with it there. Details: [`docs/DATA.md`](docs/DATA.md#hosting-on-tailscale).

## Usage

- **Home** is where the app opens: who is practising and in which language, then
  two cards. **Jump into a scene** shows the scene that is up next, asks how long
  you have, and starts it in one press; **Practice what you know** opens the Practice tab
  and says what is ready. The app's name in the top bar leads back to it.
- **Pick a scene** (on Home's scene card) opens the scene picker under the cards:
  search, category filters, collapsible collections, or a quick scene of your own.
  The top bar's account bubble (your face and name, top right) sets the target
  language, variant and level.
- **Adjust this scene** opens Customize there instead: one expandable card per slot.
  Radios for pick-one slots, checkboxes for pick-any. Units marked `default: true`
  start selected.
- **Start the scene** (on Home's card, at the end of Customize, and on the scene's
  own page, Go) runs the pack as a spoken session in the app, in one press. The dojo
  master and each character speak in their own native voice, you answer with
  push-to-talk or by typing, and a session timeline tracks the parts (setup and keys:
  [`docs/VOICE.md`](docs/VOICE.md)). Go (Home's **Voice settings, notes and export** before a scene, or the account
  menu's Voice settings) also shows the assembled prompt with a
  word/token readout and a note box for the dojo master. **Copy** puts it on the
  clipboard for any other voice agent. **Export file** writes `exports/<id>.md`.
  **Save pack** stores it in the Library of the active learner's current language (the database), named
  `<date>-<slug>`; saved packs can be loaded, cloned, moved into folders, renamed
  and deleted there, and **Recently deleted** brings a deleted one back.
- **Practice** tab: drills over the current language's phrase bank, scheduled by
  spaced repetition. Pick a mode (flashcards, listening, speak it, fill the gap,
  pictures, or mixed) and how many cards. Speak it checks what you said, and for
  Mandarin its tones too. A kids learner's Practice tab is the picture game alone.
- **Tone and pronunciation checks**: on the character card and in speak it, say
  the word and see each syllable marked right, off or not sure, with its tone
  drawn against the textbook shape; **Compare with the model** lays your take over
  the native clip. During a Mandarin scene your spoken lines are checked in the
  background and the **Tone coaching** dial (off, light, strict) sets how much the
  dojo master says about it; the recap and History show your tones over time.
  Mandarin works with Azure Speech keys or, without them, a local scorer; word
  checks for other languages need Azure. See docs/VOICE.md.
- **Progress** (in the menu): streak, words known and a belt per language. For a
  kids learner the menu has a **Sticker book** instead, with a grown-up PIN for
  handing over prizes.
- **Phrase bank** (in the Library): every word the dojo master explains in a
  session lands in the current language's bank, with the line it came from, as
  do the scene's vocabulary lists and anything you star (☆ under a tapped word)
  or add by hand. Each phrase shows how often and when you last met it, its
  mastery, and whether it is due or giving you trouble; search, filter, edit,
  suspend or delete it there. Each language has its own bank.
- **Pinyin, zhuyin and the character card** (Mandarin): the transcript, History,
  the phrase bank and Practice flashcards show pinyin (or zhuyin, or nothing: the Readings switch,
  remembered per language) over the Chinese, worked out in the browser word by
  word, traditional characters and Taiwan's readings included. Tap a character
  in a word's definition or in a bank phrase for its card: stroke order you can
  replay or trace, readings, meaning, radical, strokes, its simplified or
  traditional form, and your phrases that use it. All offline; see docs/VOICE.md.
- **Content agent** (the account menu's Library tools, admins): ask for new or revised units and scenarios in plain
  language ("add a corrections unit that only flags gender agreement"). New files
  appear in the slots as soon as the commit lands. With a learner picked, the agent
  can also read that learner's phrase bank and past sessions in the active language
  through four read-only tools (a line in the drawer says whose), for requests like
  "write a scenario that drills what I keep missing". It reads them as a Postgres
  role that can only SELECT that learner's rows (docs/DATA.md §Content agent), and is
  told not to copy personal details into `content/`.

Command line export of a pack file (a pack inside `content/kids/` renders in kids mode; or pass `--mode adult|kids`):

```sh
npm run export -- content/kids/packs/2026-10-20-first-german-adventure.yaml
```

## Adult and kids libraries

There are two libraries, switched by picking a learner in the top bar's account bubble. **Adult**
is `content/`: conversation practice at a CEFR level. **Kids** is `content/kids/`:
story, play and short sessions for a child who does not read yet, with its own
slots (opening, helper character, story shape, repetition games, energy and
length), its own frame, profile, scenarios and packs, and a child-sized level
scale. The two never mix: a kids learner's packs are its own, its seed packs
are in `content/kids/packs/`, a kids export goes to `exports/kids/`, and the
agent is told which library you are looking at. Each learner's language remembers its own draft, tab and filters in the browser.

## Authoring content

`docs/CONTENT.md` is the contract: file layout, required frontmatter, placeholders
(`{{learner_name}}`, `{{target_language}}`, ...), and the assembly algorithm. Unit
bodies are written as second-person instructions to the dojo master and must be
self-contained. The seed library is Mexican Spanish with Oaxaca scenarios; add a
scenario file for any other setting or language, and pick a different target
language under Profile and this pack in the account bubble (it saves to the active learner's current
language), or add a language from the top bar's account bubble: a learner can
practise several, each with its own level, packs and History.
`content/profile.yaml` only seeds the first account's learner and serves the
offline export CLI, and the pack files under `content/packs/` seed its packs
(`npm run db:import` copies ones added later).

## Architecture

```
content/        the product: schema, frame, profile, units, scenarios, seed packs
scripts/        content.mjs (loader), assemble.mjs (pack -> markdown), export.mjs (CLI),
                claude.mjs (headless agent spawn), bank-mcp.mjs (the agent's read-only phrase-bank
                MCP server), voice.mjs (voice session helpers), tests/ (node --test)
web/server/     Vite serve-middleware API behind a same-origin wrap():
                /api/content, /api/profile, /api/packs, /api/folders, /api/pack-revisions, /api/assemble,
                /api/export, /api/chat (SSE), /api/settings, /api/voice
web/src/        React UI: SceneTab, CustomizeTab, GoTab, LibraryTab, VoicePanel, AgentDrawer/ChatPanel
data/           runtime state (chat history, model setting), gitignored
exports/        rendered prompts, gitignored
macos/          Dock app (stay-open applet + server helper), port 38400
docs/           PRD.md (decisions), CONTENT.md (format contract), VOICE.md (voice setup)
```

Stack: React 19, Vite, TypeScript strict, Tailwind 4, oxlint, Node's built-in test
runner. Same conventions as the sibling apps Atlas, Wine Guide, and Basecamp.

## Checks

```sh
npm test                       # loader, assembler, export CLI, API, agent argv
npm --prefix web run lint      # oxlint
(cd web && npx tsc -b)         # types
```

Work is tracked with beads (`bd ready`, prefix `ld`).

## License

[GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). You may use,
change and share Lingo Dojo, but if you distribute it or run a changed version
as a network service, you must offer its users the complete source under the
same license. Bundled third-party data keeps its own terms (see
`docs/VOICE.md`).

Two files are data under a different licence: `web/src/script/zh-freq.ts`, the
Mandarin reading-frequency table, and `web/src/script/zh-words.ts`, the common
words read as CC-CEDICT reads them, are derived from CC-CEDICT and
wordfreq and are licensed
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), separate from
the AGPL code; their attributions are in `web/src/script/ZH-FREQ-LICENSE.txt`.
`scripts/common-words.mjs`, the everyday words of eight languages (used to
tell which language a spoken line is in), is derived from wordfreq and is CC
BY-SA 4.0 too; its attribution is in `scripts/COMMON-WORDS-LICENSE.txt`.
