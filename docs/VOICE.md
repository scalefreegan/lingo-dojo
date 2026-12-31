# Voice practice

The Go tab can run a pack as a spoken session in the app, instead of pasting
the prompt into ChatGPT or Claude voice mode. Each speaker the frame names
(narrator, character, and in kids mode the sidekick) gets their own
native-speaker voice, and **you** decide when your turn is over.

## Set up

Keys live in `.env.local` at the repo root. It is gitignored (`.env.*` and
`*.local`), read on every request (no restart needed), and never sent to the
browser.

```sh
# ElevenLabs: voices and speech to text
ELEVENLABS_API_KEY=...
# Azure Speech: voices and speech to text (both lines needed)
AZURE_SPEECH_KEY=...
AZURE_SPEECH_REGION=eastus
# Black Forest Labs: the kids word game's pictures (docs/DATA.md §Kids word game)
BFL_API_KEY=...
# OpenAI: the word game's pictures when there is no BFL_API_KEY
OPENAI_API_KEY=...
```

`npx -y @elevenlabs/cli@latest onboard connect --env-path .env.local` writes the
ElevenLabs key for you. With no key at all, **macOS voices** (free, offline)
still work for listening, and you can type your answers.

ElevenLabs speaks only with voices in your account, and a new account has
few native speakers. Under Voice settings, **Browse the Voice Library** lists
the shared library's native speakers of the pack's locale (e.g. 305 for
es-MX), with each voice's description, accent, age, use, and popularity
(characters spoken this year, times added). Filter by gender, search
("warm", "older", "storyteller"), sort by use, trend, adds, or newest, and ▶ a
sample (the sharer's preview file; it costs nothing). **Use as…** adds the
voice to your ElevenLabs account (`POST /v1/voices/add`, a library add, not a
clone) and puts it in that slot. Remove voices you no longer want on
elevenlabs.io.

## Starting the scene

One press starts a session (ld-h47.1): **Start the scene**, on Home's scene
card, at the end of Home's Adjust this scene panel (Customize), and on the
Go tab's card. There is no
second button: the press opens the session and asks for the dojo master's
opening as soon as the voice settings are in.

- **Who sends it.** `App.startScene` bumps `startSeq` and shows Go.
  `VoicePanel` takes each bump up once (`starting`), and `VoiceSession` acts
  on it in one effect. The Go tab's card sets the same flag itself.
- **Never over a session that is going.** While one is (the opening on its
  way counts), the page's buttons read **Back to the scene** and only show
  Go; anywhere but Go the top bar shows a **Back to the scene** pill
  (ld-8fh, in place of the strip that sat under the tabs). The session reports which it is
  (`SceneStatus`: `idle`, `live`, `ended`).
- **After one has ended** the press makes way for the next as Restart does
  (the ended one is in History) and starts it. **Play it again**, above the
  recap, is the same press.
- **A reload's session** is gone on with, not started over: a press waits
  until it is known whether one was kept.
- **A session open in another tab** of this browser: a press on Home or in
  Customize starts nothing; the Go tab's card says so, and its own button
  starts a new one here.
- **Where it can't start** (no voice provider set up, no locale for the
  language, the settings failing to load) the request is dropped and the
  card shows why, with its own Start once there is something to start. With
  an empty random pool the press only shows Go, whose scene card says why;
  nothing is sent, so an ended session's recap stays. A press is dropped too
  if Go is left before the voice settings arrive: nothing starts behind
  another tab.
- **A press while a reload's session is being picked up** follows the rules
  above once it is: a session still going is left alone, an ended one makes
  way.
- **Looking first.** Go reached by Home's **Voice settings, notes and
  export**, or by the account menu's **Voice settings** (which opens the
  settings too, `settingsSeq`), starts nothing. Its card
  has **Voice settings** under the button, which opens the session with the
  settings showing and a Start of its own. History's Play again and
  Clone still land on Go without starting.

## Home

Where a page load lands (ld-h47.3, `web/src/components/HomeView.tsx`), and a
switch of learner or language: a greeting with the learner's name and the
active language, then two cards.

- **Jump into a scene** (kids: Play a scene): the scene the draft holds, and
  **Start the scene**, the same one press as everywhere else (above). While a
  session is going the card says so and its buttons are **Back to the scene**
  and **End it and pick another** (ld-1rx4).
  With no scene picked the button is **Pick a scene**; with an empty random
  pool it is off and the card says why. After a scene has ended **See your
  last recap** leads to Go, where its recap stays until the next one starts.
- **Setting the scene up, here** (ld-8fh). Scene and Customize are not tabs
  any more. **Pick a scene** / **Pick another scene** opens the scene picker
  (`SceneTab.tsx`) as a panel under the cards, **Adjust this scene** opens
  Customize (`CustomizeTab.tsx`) there instead: one at a time (App's
  `homePanel`), scrolled into view, closed with **Done**; the picker's
  **Next** moves on to Adjust. New pack and loading a pack open Home with
  the picker. **Voice settings, notes and export** (kids: **Voice settings**)
  leads to Go before a scene starts, with or without a scene picked (the
  voices, the dojo master's note, Save, Export and Copy prompt are there);
  the setup's warnings show as a count on the card. Home scrolls to a panel
  only when one opens, never on coming back to it; a panel opened from
  elsewhere (the bar's Scene, New pack, a loaded pack) is scrolled to and
  focused even when it was open already (App's `panelFocus`). A started
  scene closes the panel. Go's **← Home** leads back. Older docs that say "the Scene tab" or
  "the Customize tab" mean these panels.
- **Mochi says your phrases** (ld-o5a). Above the greeting, Mochi shows
  one of the learner's own bank phrases in a speech bubble (from the 30
  most recent, those with words and not suspended, shuffled; its meaning
  under it for an adult, never for kids; pinyin over Chinese; a fixed size,
  so nothing below moves),
  a new one every 4.5 s with a hop (9 s and no hop with reduced motion),
  paused while a mouse is over it or the page is hidden. One read of `GET
  /api/phrases`, nothing spoken, hidden from screen readers; an empty bank
  shows Mochi as before. Practice's card has its own mascot, Kame the turtle.
- **Practice what you know** (kids: Play the word game): the Practice tab,
  set up here like the scene beside it (ld-o5a): for an adult, the card
  shows what is ready for the drill picked, the **Drill** (Flashcards,
  Listening, Speak it, Fill the gap, Pictures, Mixed) and **How many
  cards?** (5, 10, 20), kept in the language's `practice` choice the tab
  reads (`web/src/practicePrefs.ts`), and **Start practice** (Play pictures
  for the picture game) opens the tab and starts the session as soon as its
  counts are in, and only when that would get cards (`startsOnArrival`:
  something ready, or for Fill the gap sentences waiting to be written
  while today's writing isn't used up or under way); otherwise the
  tab's start screen says why. The tab takes the request as it opens and
  drops it on a failed read, a changed choice or a round already going, so
  it never starts later. A round left going shows on the card ("Going
  now", **Back to your practice**). **More options**
  is the tab's start screen (which way, the stats). The bar's Practice only
  opens the tab.
  For an adult the card says what is waiting, in one sentence from the counts
  of `GET /api/practice` (`practiceLine` in `web/src/home.ts`), asked for the
  drill the tab will open on (the language's kept `practice` choice,
  `practiceAsk`): what a session started now would ask, with the day's
  limits taken off as the tab's own "N cards ready" does, else why there is
  nothing (today's limit, today's new cards done, nothing in the bank). With
  the picture game as the kept drill there is no count and no read. That
  read is the one the Practice tab opens with and starts no generation call.
  A kids learner's card has no numbers and makes no call.
- **Getting there.** The app's name in the top bar, Home in the account
  menu's Go to, and Go's **← Home**. The bar's **Scene** (ld-00y) opens Home
  with this scene's setup (Customize; the picker while none is picked), in
  the slot that reads Back to the scene while one is going.
- **Landing.** The last tab is no longer remembered between loads. The one
  exception is a session this browser keeps that is still going
  (`sessionGoingOn`, `web/src/liveSession.ts`): a reload goes on with it, so
  the page comes back on Go (§Reload). An ended one's recap is in History,
  so the page lands on Home. The check reads what is kept without taking
  the session's lock, so a second tab of the same language also lands on Go,
  whose card says the session is open in another tab.

## How a turn works

```
browser mic ─▶ 16 kHz WAV ─▶ POST /api/voice/transcribe ─▶ ElevenLabs Scribe v2 / Azure fast transcription
                                                              │
         ◀── audio per line ◀─ POST /api/voice/speak ◀─ lines ◀─ POST /api/voice/turn (claude -p, no tools)
```

- **Turn**: the assembled pack plus a short delivery adapter
  (`scripts/voice.mjs` `voiceAdapter`) is the system prompt; the client sends the
  session history every turn, and the prompt replays its last 60 entries. The
  server also saves each turn (Saved conversations, below), but the
  browser's copy is what a turn is answered from. The reply comes back as
  `NARRATOR-F:` / `CHARACTER-M:` / `SIDEKICK-F:` lines: speaker plus gender,
  taken from the units and the scenario's roles (Doña Carmen is `-F`, a Don
  `-M`). Each line is spoken by the voice in that speaker's slot for that
  gender, so a woman vendor gets a woman's voice. Every tagged line is its
  own row in the transcript, even when the speaker repeats (a dictated
  vocabulary list is term, pause, meaning, one line each); only an untagged
  line continues the row before it. A tool-less turn takes about 4 s.
- **Language marks**: the dojo master wraps every target-language word or
  phrase in `<t>…</t>` (a whole in-scene line included). Each line is split into
  target and native segments, and every segment is spoken by the **same
  speaker's voice** with that language's pronunciation: ElevenLabs gets
  `language_code` per segment, a multilingual Azure voice gets an SSML
  `<lang xml:lang>`. The voice never changes mid-line: native-language text is
  read by the same native target-language speaker (with their accent, as the
  frame asks). macOS voices take no language hint, so there the marks only
  highlight target words in the transcript.
- **Listen**: speech is transcribed as the **target language** (Scribe's
  `language_code`), not guessed per clip: accented Spanish was otherwise
  heard as English. English can always be typed. The target phrases from the
  dojo master's last two turns, the thing you were just asked to say, go
  along as Scribe `keyterms`, so "¿a cómo?" isn't heard as "ah, ¿cómo?".
  So do the scene's own `vocab` terms and the learner's most recent bank
  phrases (ld-7q4): the page sends only the conversation's id
  (`?conversation=`), and the server reads the scenario that conversation
  stored (`scenario_id`: for a random scene, the one drawn) from the
  library, and the bank's phrases (the 20 most recently seen, complete,
  not suspended) for that language profile. Nothing else a client sends can
  name a list; the route is a learner route (409 `stale_learner`), an
  unknown, malformed or other-learner id just adds nothing, and a failed
  read costs the hints, not the transcription. A scenario written for
  another language than the session's adds no vocab. Hints never help a
  recall: no source (including the master's own phrases) sends a phrase of
  the conversation's frozen review (`pack_snapshot.review.phraseIds`, which
  holds a revisit's kept phrases too) or a revisit's kept texts. A First
  steps drill, whose words are short, said alone and so the easiest to
  mishear ("un" came back as "Euh"), sends one list only: every word the
  narrator has taught aloud so far this session, both glossed and spoken
  (`drillKeyterms`), read from all of its stored turns. The whole set says
  "one of these", never which, so it doesn't answer a recall question; that
  is why a repeated drill's review words are in it too, once taught aloud.
  The page's own terms, which could name just one, are ignored, also when
  the turns can't be read (then no hints). The drill's prompt has the
  narrator take a plausible mishearing as the word, never another word of
  the drill (馬 for 媽), and correct a sound only on a
  [PRONUNCIATION CHECK] (`drillHearingRule`); the recap is told the same
  (`extractionPrompt`'s `drill`). A short word that still comes back as
  something else is compared with the recording: §Hearing a drill's words.
  Only Scribe
  reads anything: other providers skip the reads. A direct request to
  the dojo master (native language) sends no id, so no hints. Scribe's
  limits (ElevenLabs speech-to-text reference, `keyterms`): each term at
  most 50 characters and 5 words, none containing `< > { } [ ] \`, at most
  1000 terms, a 20% surcharge, and over 100 terms a 20 s minimum billable
  duration; we send at most 100 (`scripts/voice.mjs` `keytermsFrom`), shared
  out as 30 from the master's phrases, 50 from the scene, 20 from the bank,
  deduplicated (`scripts/keyterms.mjs`). Kids' sessions too: the words are
  the target-language ones the recording is already being sent to Scribe
  for. Azure gets both locales as candidates and no keyterms (its
  equivalent, phrase lists, needs the streaming SDK); macOS has no STT here.
- **Timing**: lines are separated by a short pause, 0.4 s between people in
  the scene, 0.2 s for the same speaker, and 0.8 s whenever the narrator and
  the scene hand over (never less than 0.6 s there, and never an overlap).
  The dojo master can set its own: `<pause 1.2>` before a line waits first
  (a vendor weighing tomatoes), and `<overlap 0.4>` starts it before the
  previous line ends (people cutting each other off; at most 1.5 s, up to 4 s
  for a pause). The length is the number the mark starts with: `<pause 1.5>`,
  `<pause1.5>`, `<pause: 1.5>`, `<overlap -0.4>`, with an optional unit
  (`2s`, `800ms`, `500 milisegundos`) and any note after it, of any length,
  `<t>` marks included. A mark that
  doesn't start with a number ("<pause while she counts 20 pesos>") is an
  ordinary pause; either way it is never spoken, bold or not. The server resolves each line's `pauseMs`
  (`scripts/voice.mjs` `linePauseMs`), and the player waits, or starts the
  next clip early with both playing. Segments within a line run back to back.
- **Speak**: one call per segment; the browser plays one while the next is
  being made. Segments are cached for ▶ replay, by their place in the
  transcript and all that was asked of the voice (`clipKey`): a dropped
  reply's places are used again by the next one. What a replay, a pause or a
  slow voice does to the reply: §Playback, below.
- **Your turn ends** when you tap Done (the default, best for thinking out loud
  and for kids) or after a pause you choose (0.5–5 s). The pause only counts
  once you've started talking, so a long think before the first word is fine.
  "Check what it heard before sending" puts the transcript in the box to fix
  first. Talking or sending while the dojo master speaks cuts them off.
  Space toggles the mic.
- **Help 💡 and Skip ⏭**: Help sends `[help]`. The dojo master steps out
  as the narrator, says in one sentence what you're being asked, and gives a
  hint, not the answer. Pressing it again gives a bigger hint, and the third
  time the full answer to repeat. Skip sends `[skip]`, and the dojo master
  moves on to the next step. Both cut off speech like Talk does, and show as
  "Asked for help" / "Skipped" in the transcript. The adapter in
  `scripts/voice.mjs` defines both messages (`HELP`, `SKIP`).
- **The talk dock** (ld-415.1): everything the learner does in a session
  (choices, status and errors, quick requests, the box, Talk) is one block
  under the transcript (`.talk-dock`, `voice-dock`). Below 64rem it is fixed
  to the bottom of the screen, whatever the page's scroll, and the transcript
  takes the height between the bars and it; on a wide screen it sticks to the
  bottom of the session card. `VoicePanel` keeps its height in `--dock` on
  `<html>` (0 on a wide screen, on another tab, and removed at End): `<main>`
  pads by it and the transcript's height is worked out from it. On a phone
  the page moves to the transcript once at Start and once when the session's
  parts arrive, and never again by itself. Below 40rem it is mic first: Help,
  Stop, End and a big Talk button; ⋯ opens the rest (Dojo master, Explain,
  Skip, Copy, Restart) and ⌨ the box, which also opens by itself when there
  is something in it.
- **The composer**: a text box that grows with its text, then the Talk
  button (a sound wave, ■ while recording) and ▶ Send. A spoken answer is
  sent when you tap ■, unless "let me check what it heard" is on, when it
  lands in the box for ▶. Above it are quick requests: Help, Stop, Dojo
  master, Explain, Skip.
- **🔎 Explain** sends `[explain]`: the narrator explains what was just said
  (meaning, key word or structure, any local note) and hands back.
- **Check-in choices.** When the dojo master asks how the session should go,
  it ends the turn with a `CHOICES:` line (shown, never spoken;
  `parseChoices`). The latest turn's choices show as buttons, plus "🎙 I'll
  tell you". A tapped choice goes as `[direct] <choice>`. At most
  `MAX_CHOICES` (5).
- **Answer choices** (ld-415.2). A choice wholly inside `<t>…</t>` is a phrase
  or word to answer a practice question with: it keeps the mark wherever it
  is stored or replayed (`cleanChoice`, `spokenChoice` in
  `scripts/choices.mjs`), shows without it, and a tap sends `[pick] <words>`,
  which the dojo master takes as said. The recap's transcript says what was
  on screen and that an answer was tapped, so a tapped phrase is `understood`
  (or `confused`), never `produced`, and one said with the choices up is
  `produced_with_help` at most; a session without any has the recap prompt it
  always had.
- **Practice parts and the veil** (ld-415.2). A warm-up unit with `practice:`
  (docs/CONTENT.md §Practice parts) is two parts of the session, the second
  of kind `practice`, and `planDirective` adds its rules only then: the ways
  to practise as a CHOICES line, answers as `<t>` choices, and that the part
  is named only in a turn that ends in a practice question. While the
  session is in one, the Go tab blurs every entry before the latest question
  (`veiled` in `Transcript.tsx`: also `inert`, so no selection, find-in-page
  or screen reader) until the part ends. **Show** lifts it for that part;
  **Hide while recalling** turns it off, remembered for the language
  (docs/DATA.md §Kept choices).
- **Phrase hints** (ld-uvj). While a scene is going, the phrases it has
  taught stay in view: a **Phrases** column beside the session card from
  80rem up, a **Phrases (N)** row in the talk dock that opens below that
  (`PhraseHints.tsx`). The list is built in the browser from the turns' own
  GLOSS entries (`sessionHints` in `web/src/hints.ts`): no prompt change, no
  model call, nothing stored. A turn belongs to the part its STAGE line
  names. In a teaching part (a warm-up, its practice part, a kids game)
  every gloss of at most 8 words is a hint, so a taught sentence like "To
  this address, please" is kept; anywhere else only a word or set phrase of
  at most 3 words is (a longer gloss there is that line's translation). The
  first wording of a term wins; past 40 the scene's oldest words go first,
  and what a warm-up taught only when the taught phrases alone are more
  than 40 (their oldest). The list has no controls of its own: the
  transcript's words stay the place to tap for a definition or a star (a
  Chinese character still opens its card, as anywhere). In a practice part with the
  veil on, the list is blurred and inert with the lines, and either
  **Show** lifts both. The hints have their own size (A− / A+, the kept
  choice `hints-size`, Normal by default), apart from the dialogue's Size:
  at the dialogue's Largest they crowded the column. On a wide screen the
  column tucks away to the right (its heading's ▸) into a slim rail like the
  timeline's on the left: 💡, the count and ◂ to open it again
  (`hints-folded`, remembered per language); the dock's row folds as it did.
  **Phrase hints: on/off** above the transcript is the
  learner's choice per language (`phrase-hints`, docs/DATA.md §Kept
  choices): on for an adult until turned off, off for a kids learner until
  turned on (the same button; there is no grown-up gate).
- **The session timeline** beside the transcript lists the session's parts
  (`sessionPlan` in `scripts/voice.mjs`): the introduction, each warm-up, the
  scene and its scenario beats, then the debrief (kids: a game tagged
  `opener`, like the echo game, before the story; the other games at the
  story's start, since they come back throughout; then the ending). A unit
  listed twice is one part. The turn route names them to the dojo master (`planDirective`),
  which ends every turn with a `STAGE: <id>` line (shown, never spoken;
  `parseStage` keeps only a known id; a game that comes back inside the
  story is reported as the beat it happens in, so the timeline never runs
  backwards). A part that asks nothing of the learner (a debrief, the
  vocabulary list) runs straight into the next one in the same turn, so the
  learner never has to ask for it; only the last part closes the session.
  The timeline marks done, here and
  ahead; tapping a part sends `[jump] <id>`, and the dojo master goes
  straight there, skipping what's in between (the frame's "every warm-up
  first" rule gives way to the learner asking). It collapses to a rail of dots (remembered per browser).
  The parts live in `scripts/plan.mjs` (no imports), so the assembler's Time
  budget splits the same parts; `scripts/voice.mjs` re-exports `sessionPlan`.
- **Session length.** The Go tab asks **How long do you have?** before the
  session: 5 · 10 · 15 · 20 · 30 min · No limit (kids: 3 · 5 · 10 · No
  limit). The choice is the pack's `overrides.minutes`, so the prompt shown,
  copied and exported has a **Time budget** section (docs/CONTENT.md). A pack
  without `minutes` starts the picker at the last choice, kept per mode as
  `sessionMinutes` in the user's voice settings (`user_settings.voice` in the
  database; a PUT merges it per mode); what the
  picker shows is what the session, Copy and the export use. Save writes only
  a length that is the pack's own: one it had, or one picked for it
  (docs/CONTENT.md). The clock starts with the first
  turn, and every `/api/voice/turn` sends `elapsedMs`, the time since then.
  The browser keeps this clock even though the session is saved: its origin
  moves with every mid-session pick (below), which only the browser sees, so
  a server clock would need the pick's time from the browser anyway. It is
  kept with the session through a reload (§Reload), running on meanwhile.
  With a budget the server adds one **clock line** after the learner's words
  (`clockLine`, given the mode): minutes used, minutes left, the current part (the last
  `STAGE`), and "behind the plan" when the split has moved on. From 80% used
  it says to start closing the scene; from 100% to finish within this turn
  and the next with the short debrief, and to go along if the learner wants
  to keep going (kids: bring the story to its end and say goodbye, with a
  word of praise and one word to remember). The app never ends the session. The timeline shows the time
  left (rounded up; "Time's up, N min over" after) and **+5 min**, which adds
  five minutes to this session only: the turn's pack carries the extended
  minutes, so the Time budget and the clock agree, but the saved pack and
  the picker keep their length. Before the session the picker sets the
  total; **picked mid-session** (every pick, the length already shown again
  included), a length means that many minutes from now:
  the pacing clock starts again at the pick, the budget is exactly the length
  picked (any +5 min is dropped; +5 min then extends from there), and
  `elapsedMs` counts from the pick. Picking 3 at minute 12 reads "3 min left
  of 3" and the clock line says 0 of 3 used, not 12 of 15. The turn's Time
  budget section still splits the whole session's parts; a session already
  past the early ones is ahead of that split, which the clock line calls on
  pace, never behind.
  Each turn reads the budget and the pack at request time (refs, not the
  closure of the render that started it), so a +5 min or a new length counts
  from the next turn even in a hands-free chain. Restart resets the clock
  and the extra minutes. No limit is the old behaviour exactly: no
  Time budget, no clock line.
- **Recall** (docs/DATA.md §Recall in sessions, "As built (phase 6)").
  The pack's recall unit puts a few bank phrases (due, in trouble, starred)
  in the system prompt, chosen once when the session's conversation is
  created and stored with it, so every turn and the recap see the same
  list; the Go tab shows it under "How long do you
  have?", closed ("Revisiting 4 phrases from your bank"). Each turn also
  appends bank phrases matching the learner's words or the dojo master's
  last line, with how well they're known, after the learner's message.
  The dojo master may answer a question about past practice with one
  `LOOKUP: <query>` line: the server searches the bank and past sessions'
  recaps, asks once more with the results, discards the first reply and
  records the lookup on the turn. The LOOKUP line is never spoken. If the
  second call fails or times out (45 s), the first reply's spoken lines
  stand, or the narrator says "I couldn't look that up just now. Let's
  carry on." (English, fixed). The bank is read once per turn with no
  locks (words only; about 5 ms at 600 phrases, 50 ms at 6,000);
  `LINGO_DEBUG_RECALL=1` logs each turn's timing to the server console.
- **Shown-not-spoken lines** (`GLOSS:`, `CHOICES:`, `STAGE:`) are matched by
  their exact upper-case label (`OPTIONS:` is an older name for
  `CHOICES:`), with or without a speaker tag (any case) or a timing mark in
  front, so a spoken "Options: …" stays speech. `LOOKUP` is matched in any
  case with a colon or a dash ("Lookup -", "lookup:"), since a spoken
  lookup would leak the query; "Look up at the sky" stays speech.
- **Dojo master** (formerly 💬 English) is a direct line to the dojo master,
  outside the practice. The narrator first says a fixed "Yes? I'm
  listening." (English learners only; a cached clip, not a model turn), then
  the mic opens: "switch the scene to a taco stand", "redo that one",
  "slower please". It records in your native language with no target hints,
  and the message goes as `[direct] …`, which the adapter says is a request
  to act on, not an answer to grade. With "check what it heard" on, the
  words wait in the text box under a small **💬 To the dojo master** tag;
  Send sends them, and the tag's × turns them into an answer in the scene.
- **Definitions.** Each turn ends with a `GLOSS:` line the app shows but
  never speaks: `term = meaning` entries split by ` | `, a translation of
  each whole target-language sentence plus up to six key words or set
  phrases. `parseGlosses` reads it (capped at `MAX_GLOSSES`), and the
  transcript makes each term tappable. Words and short phrases are
  underlined, and a whole line opens its translation. A word glossed in an
  earlier turn stays tappable later, because the dojo master doesn't gloss
  it twice. Glosses go back in the replay, so the model keeps the format,
  and Copy transcript includes them. The turn also puts its glosses of up
  to three words in the language's phrase bank, and a tapped word's card
  has ☆ Star to keep it there starred (docs/DATA.md §Phrase capture).
- **Pinyin and zhuyin.** For a Mandarin target (`zh-*` / `cmn-*`, but not
  zh-HK / zh-MO, which the app uses for Cantonese) the target-language
  segments, and only those, carry their reading over each character in a
  `<ruby>`: pinyin with tone marks, or zhuyin (bopomofo) for learners who
  read it. A switch above the transcript (Readings: Off / Pinyin / Zhuyin)
  is remembered per language profile (docs/DATA.md §Kept choices) and
  defaults to Pinyin; the same switch is on a History transcript,
  the phrase bank and Practice (over the target words only where a card
  already shows them: a recognize prompt, the answer once it is out), and
  nothing shows for a language without a reading aid.
  The readings come from the browser, not the dojo master or a model:
  `web/src/script/zh.ts` runs pinyin-pro word by word (so 銀行 reads yín
  háng, 長大 zhǎng dà) over the text spelled in simplified characters one
  for one (its word list is simplified). The spelling is OpenCC's
  traditional → simplified tables (`web/src/script/t2s.ts`: TSPhrases then
  TSCharacters, longest match), which choose by the word where a character
  has several simplified forms (蘋果 苹果 píng guǒ, 瞭解 了解, 徵求 征求 but
  宮商角徵羽, 乾淨 干净 but 乾隆); t2s.ts runs them itself so every character
  keeps its place (a table entry that is not one for one is taken character
  by character), and decides Taiwan's 著 by its neighbours (看著 zhe, 睡著
  zháo, 著名 zhù). OpenCC assumes traditional input, so simplified text is
  never converted (it would turn 打坏 into 打坯, pī): a zh-TW profile's text
  always is converted; a zh-CN profile's is decided by its characters
  (`scriptOf`): one with a traditional-only character (見 這 們 蘋) is
  converted, else one with a simplified-only character (们 这 发) is read
  as it is, and one with neither (乾杯, 看著, 於是, 瞭解) is converted with
  著 read zhù unless its neighbours make it zhe / zháo / zhuó (著者, 合著
  stay zhù) and 徵 kept as the note alone or beside another. A phrase whose
  key is already simplified text (坏, 么 …) is never applied, and a 瞭
  OpenCC spells 了 (明瞭, 瞭解) is always liǎo, the particle after it le. Then it applies Taiwan's standard readings for a zh-TW
  profile (星期 xīng qí, 垃圾 lè sè). A traditional character that shares
  its simplified form with another keeps a reading of its own (髮 fà, never
  發's fā; 幹 gàn, not 乾's gān); any other reading from the word stands,
  since the library's lists for traditional characters are short (間 lists
  only jiàn: 時間 is shí jiān). A short correction list (`READING_FIXES`:
  囂 xiāo, 睡不著 / 找不著 / 用不著 / 犯不著 zháo, 處理不當 dàng, 年輕有為
  wéi, 挨餓 / 挨打 ái, 簡單明瞭 liǎo, 北斗星 dǒu) fixes everyday words the library misreads in either
  script; each entry wins over the library's word matching even across two
  words, so only ones that can't misfire are kept (和面 would read
  牛奶和面包 huó), found by the CC-CEDICT sweep (`npm run pinyin:sweep`,
  `scripts/pinyin-sweep.mjs`: every traditional headword of CC-CEDICT read
  for zh-TW and zh-CN and its simplified one for zh-CN, compared with the
  dictionary; run by hand, the dictionary downloaded into the gitignored
  `data/cedict/`, nothing of it shipped). A **frequency prior** (ld-op2,
  `web/src/script/zh-freq.ts`, built by `npm run pinyin:freq`,
  `scripts/gen-zh-freq.mjs`) settles what no dictionary word does. The
  library's dictionary holds only the words whose reading is not a
  character's default, so a character in a one-character segment is read
  by default; the prior chooses there instead. **The order of authority**
  is: a word of the library's dictionary, then a checked reading hint
  (below), then the prior's word tables, then the per-character choice. A
  prior entry never replaces a reading the library's dictionary settled
  unless the table marks it a correction (`!` before the reading,
  `prior.fixes`: 86 words where CC-CEDICT reads that exact word otherwise,
  执行长 zhǎng, 大将军 jiāng). (1) A character alone (no Chinese character
  beside it) and the character card lead with its most frequent reading
  (`RANKS`: 了 le, 量 liàng, 只 zhǐ, 誰 shéi), which replaces the library's
  first only on strong evidence (twice the frequency mass, a reading the
  character has as a word by itself, and Unihan's kMandarin agreeing: 長
  alone stays cháng, 佛 fó). A traditional character and its simplified
  form lead with the same reading: one that maps to its simplified form
  alone takes that form's entry, one that shares it (為 and 爲 with 为,
  發 and 髮 with 发) leads with the simplified form's first reading where
  it has it (為 wèi like 为; 髮 fà, having no fā). 著 and 乾 have no entry:
  著 alone in a zh-TW text is zhe, since Taiwan writes 著 for the particle
  着 and that is by far its commonest use there (zhù is 著名's, which the
  dictionary settles), and 乾 is gān. (2) Inside a longer run, a character
  no word settles takes its `FALLBACK` only where the default is
  ultra-rare: one other reading has at least 90% of the character's use
  (`FALLBACK_SHARE`) and the default is no word by itself in CC-CEDICT.
  18 characters remain (傖 嗨 妳 崁 暍 歙 猓 琿 簿 籲 糝 菟 蚵 誰 谁 鏜 雋
  鱖; five that qualified are refused by hand, `FALLBACK_SKIP`: 疋, pǐ in
  一疋布; 拚, pīn in 拚命 and 打拚 as readily as pàn; 摑, guó by Taiwan's
  standard; 輾/辗, niǎn in 輾過); 61 that a
  plain majority would take do not, among them 粘 (82%), 逮, 剥, 豁, 倔,
  拧, 咀, whose defaults are everyday words the dictionary lacks (粘土,
  逮住, 剥皮, 豁口, 很倔, 拧紧), and never 地 得 兒 著 了, which have rules.
  (3) `WORDS`, some 810 common words the reader still got wrong, apply
  only where the word is the whole run of characters (a bank phrase, a
  gloss, a card), so none can fire across a word boundary. (4) `ANYWHERE`,
  some 810 more, apply inside a sentence too (局长来了 zhǎng, 排行榜 háng,
  农民种植水稻 zhòng): unlike `READING_FIXES` they are not the library's
  custom words but a pass of the reader's own, which applies one only
  where it **stands between word boundaries of the platform's segmenter**
  (`Intl.Segmenter("zh")`, ICU's dictionary: 第五|行, so 五行 wǔ xíng is
  not read into 第五行; 这种|植物; 局|长期; where there is no segmenter
  nothing of (4) applies), its edges cut through no word of the library's
  dictionary, and no `BLOCK` word stands across them (the common words it
  would misread where the segmenter doesn't say: 视 + 为了, never 视为 +
  了). The builder audits each by frequency: for every way to cut the word
  in two, every word ending with its first part against every word
  starting with its second, read by the reader itself in context; a common
  word running beyond the entry's part that would be misread goes on its
  block list, and what is left to chance must be under a tenth of the
  word's own use (`MISFIRE_MARGIN`; the two meeting by chance, which
  undercounts collocations, hence the margin); it must also take effect
  beside three quarters of the common one-character words. A
  two-character word ending in a particle is never corrected (穿着 is 穿 +
  着 zhe far more often than chuān zhuó, attire), nor one starting with a
  numeral (一行字 yī háng beside 一行 yī xíng, a party), and a spelling
  several headwords share takes a correction only if none reads worse.
  No entry mixes CC-CEDICT's syllable with the reader's tone for one
  repeated character (`mixesTones`: 转转 [zhuan4 zhuan5] came out zhuàn
  zhuǎn, 吵吵 chāo chǎo; such a word gets no entry and reads as before),
  and a few words CC-CEDICT reads as everyday use doesn't get none
  (`WORD_SKIP`: 狗狗 [gou3 gou1], 宏碁 [Hong2 ji1], 喳喳, 懒洋洋, 柏柏尔);
  a test lists every entry left with a repeated character (32, read the
  same each time except 数数 shǔ shù and 糊糊 hú hu). Two block words are
  added by hand (`HAND_BLOCK`), where the word across the edge is not
  itself misread so the audit can't find it: 小心 before 心脏 (衣服不小心脏了
  zāng) and 葡萄干 before 干嘛 (我想吃葡萄干嘛 gān). The general form of
  that rule, blocking an entry wherever a more frequent word runs across
  its edge (`--overlap`), was measured and not kept: the table grows from
  72 KB to 198 KB (94 KB gzipped), the sweep gets 3 or 4 headwords worse,
  and on the sentences below it trades two fixes (这最为重要, 他不当回事)
  for one (这只得奖的猫). **The segmenter is the platform's**: the server
  (Node's ICU) checks hints and the browser (its own ICU) draws the
  readings, so on a string that can be cut two ways an in-sentence entry
  may apply on one and not the other; the difference is one syllable of
  such a string, never an error. With no `Intl.Segmenter` at all (4)
  does not apply and a hint is laid only over a whole run of characters:
  the readings are then main's plus (1) to (3). The tests assert readings
  that hinge on no contested boundary, and no exact list of misreads.
  Sources: CC-CEDICT's readings weighted by wordfreq's Chinese word list,
  with Unihan's kHanyuPinlu to split a one-character word's count between
  its readings; wordfreq is pinned at a commit and Unihan at 18.0.0, each
  download checked against a SHA-256 in the generator (CC-CEDICT has no
  versioned URL); all go into gitignored caches (`data/cedict/`,
  `data/freq/`), only the derived table committed (72 KB, 35 KB gzipped,
  in the reader's on-demand chunk). **Measured** (2026-11-21, `npm run
  pinyin:freq -- --report`, and `--holdout`):
  - Sweep, headwords disagreeing with CC-CEDICT before → after (110,382):
    zh-TW 3,704 → 2,597, traditional read as zh-CN 3,763 → 2,629,
    simplified 3,919 → 2,735; no headword reads worse in any of the three
    (the builder drops whatever would make one).
  - By frequency (wordfreq's top N words with a CC-CEDICT entry, the word
    alone; share of running text frequency-weighted), simplified: top
    1,000 1 → 0; 2,000 5 → 0; 5,000 28 (0.56%, 0.224% of text) → 3 (0.06%,
    0.018%); 10,000 80 → 5; 20,000 213 (1.06%, 0.361%) → 17 (0.09%,
    0.026%). Traditional zh-TW: 0 → 0; 3 → 0; 24 → 3; 70 → 5; 196 → 20.
    Inside a sentence frame (他们…吗), simplified: 1 → 0; 5 → 0; 29 → 6;
    82 → 21; 215 (0.369% of text) → 55 (0.077%); traditional 0 → 0; 3 → 0;
    25 → 6; 72 → 21; 199 → 58. Left in the top 5,000:
    穿着 (zhuó or 穿 + 着), 一行 (xíng or háng), 美的 (the brand Midea),
    and in the frame 不当, 还给 and 若干 (the frame's 吗 makes 干吗): all
    read both ways in real text, so none is corrected by hand.
  - Held out (the tables built from a seeded 80% of the headwords, read on
    the other 21,853): the fallback alone fixes 7 and worsens 1 (zh-TW),
    10 and 1 (traditional zh-CN), 9 and 0 (simplified); the one is 雋譽.
  - Not CC-CEDICT's headwords (`scripts/tests/zh-everyday.mjs`, written by
    hand: 276 everyday words with a many-reading character, 87 sentences
    aimed at `ANYWHERE` words, half with the word's characters meeting
    across two words): the fallback alone changes none; the whole prior
    fixes 9 words (6 in a sentence frame) and worsens none; it fixes 26
    sentences and worsens 3, each truly ambiguous as written, where the
    segmenter takes the word: 这只不过河的猫 (只不过), 这条船长十米 (船长),
    这只得奖的猫 (只得). They are left as they are.
  - A seeded sample of 100 of the simplified disagreements left: 43 truly
    wrong (mostly uncommon or technical words: 切点, 跳弹, 销冠, 卒中; 卷 juǎn
    and 斗 dǒu recur), 20 proper names, 29 classical, idiom or rare
    (夕发朝至, 宫商角徵羽, three characters the library can't read), 6
    differences of convention (neutral tones, 薄 báo/bó), 2 with both
    readings in use (穿着讲究, 粘扣).
  The sweep reads headwords as whole runs, so it measures (3) and (4)
  together; inside sentences only (1), (2) and (4) apply. `readDetail` also says which
  readings a word settled, and `ambiguousChars` which characters have
  several readings in use and none settled. The library reads every 地 dì, 得 dé and 儿 ér, so a few
  narrow rules fix the particles: 地 is de only after listed adverbs (慢慢地,
  開心地) and never where it starts a word (看看地圖); 得 is de only after
  a listed verb and before a degree word (跑得很快), never after a pronoun
  (我得走 děi, 他得滿分 dé); 儿 / 兒 is the r of erhua closing listed words
  (這兒, 一點兒, 小孩兒) and stays ér in 兒子, 女兒, 兒童. Anything the rules
  don't list keeps the library's reading. Tone marks are each character's
  own tone (no sandhi), as dictionaries print them. The
  reading is drawn by CSS from the `rt`'s attribute and the `rt` is
  aria-hidden, so copying a line copies its characters only and a screen
  reader reads them once. The reader is its own chunk, fetched only for a
  Mandarin profile with readings on. `web/src/script/script.ts` holds the
  pure helpers (which locales, the stored choice, splitting text, pinyin →
  zhuyin); Japanese furigana or Korean would be another entry there and
  another reader beside zh.ts.
- **Text size** (ld-5qe). Beside the Readings switch, for every language, Size: four "A"s
  (Normal, Large ×1.3, Larger ×1.65, Largest ×2.1; `web/src/textSize.ts`),
  remembered per language profile (`text-size`, docs/DATA.md §Kept
  choices), on the Go tab once a session has started and on a History
  transcript. It scales only the target language's words, the readings over
  them with them (their `<rt>` is in em), and the learner's own lines (the
  phrase hints have their own size, below): one CSS variable `--target-scale` on `<html>`, set by
  `ScriptProvider`, read by `.ld-target`. The English around them, the
  speaker labels and the controls keep their size; a learner's own line has
  no language marks, so only its runs in a non-Latin script scale
  (`scaledRuns`: a Spanish learner's lines stay as typed, English asked in a
  Chinese scene stays 1×). The definition card's term scales with the line.
  Scenes only: Practice and the Phrase bank keep their own sizes. Mandarin was the reason:
  at the page's 14 px a character's strokes are hard to see.
- **Playback speed** (ld-j5q). Beside Size, Speed: 0.75×, 0.9×, 1×, 1.15×,
  1.3× (`web/src/sceneSpeed.ts`), remembered per language profile
  (`scene-speed`), on the Go tab once a session has started. The browser
  plays each clip at that rate with its pitch kept (whether time-stretch bends
  Mandarin tones is not yet checked by ear: §Pace), times
  the rate the server asks for a slow piece a voice couldn't slow
  (`X-Lingo-Playback-Rate`, §Pace; `clipRate`, held to 0.5–2×), and a change
  reaches the clip already playing. Nothing fetched, cached or paid for
  changes; the dojo master's `<slow>` still slows what it marks, on top. The
  gaps between lines stretch with the speed (`pauseMs / speed`).
- **Character card.** A tapped word's definition shows its term with each
  Chinese character as a tile; so does an opened phrase in the bank (and
  the card's own list). Tapping one opens the character card (a modal:
  Escape or Close returns focus): the character large with its stroke order
  animated by Hanzi Writer (▶ Replay, ✎ Trace it to draw it stroke by
  stroke, 🔊 Hear it), its readings in pinyin and zhuyin, each with a
  speaker button and every part tappable, a sound chart (all of these
  through the cached `/api/voice/sound`: §Character sounds), meaning, radical, stroke count, its simplified or traditional
  counterpart, and the phrases in this language's bank that contain it or
  its counterpart (the bank's own search). Transcript lines keep their one
  tap (a glossed word's meaning); characters are reached through the
  definition, so the two never compete. A character tapped in a word leads
  with its reading there (蘋 from 蘋果: píng, ㄆㄧㄥˊ; 行 from 銀行: háng),
  then the rest; alone, a traditional character that is just the spelling
  of its simplified form leads with that form's usual reading (蘋 píng, 間
  jiān, 還 hái). Only the usual reading is played as the character itself;
  a word's other reading is said by an exemplar. Kids mode makes the glyph bigger,
  plays the strokes first and slower, and words it for a child. Everything
  is served by this app: stroke data from the hanzi-writer-data package at
  `/hanzi-data/<character>.json` (`web/server/hanzi.ts`, one small file per
  tap; Hanzi Writer's own default would fetch a CDN), meanings, radicals,
  stroke counts and counterparts from `web/src/script/zh-chars.json`
  (generated from the Unicode Unihan database by
  `scripts/gen-zh-chars.mjs`, its own chunk, fetched on the first tap).
  Licences: pinyin-pro, opencc-js and Hanzi Writer are MIT; OpenCC's
  dictionary data (TSPhrases, TSCharacters, in the reader's chunk) is
  Apache-2.0, its notice in `web/src/script/OPENCC-LICENSE.txt`; the
  CC-CEDICT the sweep downloads is CC BY-SA 4.0 and is never committed or
  bundled, nor is wordfreq's list (data CC BY-SA 4.0); the table derived
  from the two, `zh-freq.ts`, is therefore under CC BY-SA 4.0 itself, the
  one share-alike data file in the repository, kept under its own licence
  apart from the AGPL code (the owner's decision, PR #63; the README's
  licence section says so, `web/src/script/ZH-FREQ-LICENSE.txt` has the
  attributions); the stroke data is from
  Make Me a Hanzi under the Arphic Public License (its text ships in the
  package; the card credits it); Unihan is under the Unicode License v3,
  whose notice is in the generated files and
  `web/src/script/UNICODE-LICENSE.txt`. Unihan's meanings are terse
  dictionary glosses ("love, be fond of, like"), not lessons; the card
  puts the learner's own bank meaning first when the character is a phrase
  there. The licence text itself is served at `/hanzi-data/ARPHICPL.txt`
  (one fixed path, not a file route) and linked from the card's footer.
- **Readings can be wrong.** They are generated, not checked by a teacher,
  and the card's footer says so (and the switch's tooltip). Known gaps:
  readings follow the library's (mainland) norms apart from the small
  Taiwan table, so a zh-TW text can show a neutral tone where Taiwan says a
  full one (頭髮 is fixed; most such words are not); a word the library
  doesn't know is read character by character, each with its usual
  reading; 得 meaning "must" (děi) or "get" (dé) is left
  to the library, which reads dé for both; erhua is only fixed for the
  listed words; 著 reads zhe or zháo by context and 著名 zhù only for the
  listed neighbours. The fix for one is a test in
  `scripts/tests/script.test.mjs` and an entry in the tables in
  `web/src/script/script.ts`.

### Playback: replays, pauses and who is speaking (ld-2w2)

One voice at a time, and the learner always wins. The rules are pure, in
`web/src/playback.ts` (`floor`, `nextAfterReplay`, `restOf`,
`sessionStatus`); `VoicePanel` plays and draws them.

- **▶ on an old line borrows the floor.** It cuts the reply's line, plays,
  and then the reply goes on from its first unheard line, from that line's
  start. It never cancels the turn: a reply still being written or thought
  arrives meanwhile and waits. Replaying the very line that was next counts
  as hearing it; a line further on doesn't, so none between is lost. A second
  ▶ takes over from the first. A transcription on its way goes on too. Only an
  open mic can't be shared: ▶ drops the recording, and hands-free opens the
  mic again after.
- **Talk, Send and the quick requests stop both**, whatever state the voice
  is in (paused, still being made, replaying). While only the dojo master is
  thinking, Talk waits as before; Stop ends that.
- **Stop** ends everything, now also while the mic is opening or a recording
  is being transcribed. What was left of a whole reply is offered as
  **▶ Play the rest** (so is one cut off by opening the mic by accident); one
  still being written leaves the transcript and **Ask again** offers it.
- **A clip stopped from outside the page** (a media key, a headset, a call)
  is *paused*, and one the browser won't start by itself is *held*: the
  status says so with **▶ Resume** or **▶ Play**, and the session waits there.
  Neither counts as the line being over.
- **A line whose audio fails**, or takes over 40 s (`SPEAK_TIMEOUT_MS`; the
  server gives a provider 30 s), shows its error with **▶ Play the rest**, from
  that line. Nothing is retried by itself.
- **The status line** says who is doing what, with an icon as well as words:
  your turn, opening the mic, recording you, writing down what you said, the
  dojo master thinking, a voice being found, a voice being made (*no sound
  yet*, with the seconds, and after 8 s that it is slow and, where Talk is
  open, that you can go on without it), the
  dojo master talking (only while a clip is really playing), a line being
  replayed, paused, held. Kids read "Sensei Mochi" for the dojo master, and
  shorter lines. Mochi talks only while there is sound. ✋ Stop has a hand
  because ■ is the learner's own recording.
- **A screen reader** hears a separate hidden status (`voice-say`): a change
  of who is doing what, never the seconds, and nothing while a voice can be
  heard.

Tests: `scripts/tests/playback.test.mjs`.

### Roman spelling (ld-o7tv)

Arabic, Hindi, Japanese, Korean, Russian and Greek get a Roman spelling
beside their own script, which stays the main text (`web/shared/roman.ts`;
no migration). Mandarin keeps its pinyin and zhuyin.

- **Who writes it.** The dojo master, in square brackets on the GLOSS line
  (`romanRule`, in those languages' prompts only): Arabic leaves its short
  vowels out and a kanji has several readings, so rules can't. The spelling
  is precise (ḥ ṣ ʿ, ā) and as said aloud (*ash-shams*; stress marked in
  Russian and Greek). On 14 first turns with the real model (2026-12-23, six
  languages and Egyptian) every gloss had one; nobody but Claude has judged
  them.
- **What is checked.** `cleanRoman`: Latin letters (and digits) only, for a
  term in the script, of a believable length; punctuation goes, and a plain
  ' in Arabic becomes the ʿ or ʾ it stands for. A wrong vowel can't be
  caught. It is kept as the gloss's and the bank phrase's `reading`; the
  replay and the bank ask for the same form (`isSpelling`), so a spelling
  that is shown is also kept. Sessions and phrases from
  before have none until the phrase comes up again.
- **Where it shows.** The Readings switch (the `ruby` choice): Off; Phrases
  (the default): the phrase list, the definition box, the phrase bank, a
  practice answer; Everywhere: over the conversation's words too, or whole
  under the line where words can't be matched one to one (Japanese).
- Arabic pieces are drawn right to left (`dirOf`), with an English full stop
  after one kept outside it (`splitTail`).

### Sound guide (ld-o7tv)

**Sounds**, beside the Readings switch and in the definition box (the word's
own sounds first), opens `SoundGuide.tsx`: each letter and mark of that
spelling, how it is made, a word to hear, and **Train your ear**, which says
one of two words a single sound apart. The contents are fixed
(`web/src/script/roman-sounds.ts`), checked against dictionaries by Claude
and by no fluent speaker; nothing is stored or scored. A word's own sounds
(`soundsIn`) are read from its spelling and, where that can't say, from the
word (`when`): *hanguk* (한국) has no ng. While the guide is open the scene's
mic stays closed (`HoldMicContext`), so a sound tried aloud is never sent as
an answer; hands-free opens it again after. Mandarin opens its sound chart.

### Hearing a phrase again (ld-o7tv)

▶ beside each phrase in the phrase list, and ▶ and **Slow** in the definition
box, in every language (`SayButtons.tsx`, `web/src/say.ts`). Nothing plays
until pressed. `POST /api/voice/phrase` says at most 200 characters in the
narrator's saved or default voice (not the scene's drawn cast) through the
audio cache, so each is paid for once per voice and speed; a busy server (429)
is asked again, and a corrected Mandarin reading makes a new clip. Slow is the
careful pace; a voice that can't slow down is slowed by the page
(`X-Lingo-Playback-Rate`). In a scene it borrows the floor as ▶ on a line
does (§Playback): the narrator waits and goes on, a recording is dropped.

### Hearing yourself (ld-q15d)

Under each line the learner said in a live scene (`HearBack.tsx`; pure rules
`web/src/hearBack.ts`):

- **▶ Me** plays their recording, always at the speed it was said. **▶
  Heard** has the narrator say the transcript, **Slow** says it slowly, and
  **Both** plays the recording and then the narrator. Kids read "Hear me"
  and "Hear Mochi".
- **A line that isn't what was recorded** (typed, tapped, or edited or joined
  in the box before sending) offers only **▶ Hear it** and Slow. A spoken
  request to the dojo master offers only ▶ Me. Words waiting to be sent keep
  their recording whatever is pressed or said meanwhile (`WaitingTake`). A line over 200 characters has
  no narrator (`phraseToSay` in `web/shared/phrase.ts`, the route's own rule).
- **Recordings stay in the page's memory** (`takes` in `VoicePanel`): never
  stored. A reload or the next session forgets them; after End they stay
  while the transcript is on screen. History has no buttons.
- **The narrator's half is `/api/voice/phrase`** (§Hearing a phrase again):
  asked for only on a press, cached per user, and it borrows the floor.
- **"Heard" is not a pronunciation score.** Transcription is forgiving, is
  given the expected words as hints by some providers, and a drill's matched
  word replaces what was transcribed (§Hearing a drill's words). The tone and
  word marks are the judge.

Tests: `scripts/tests/hear-back.test.mjs`.

### Reading hints (ld-op2)

The reader guesses a reading from the text; the dojo master wrote the line
and knows which one it meant. A Mandarin GLOSS entry may therefore carry
its pinyin in square brackets, `GLOSS: 銀行 [yín háng] = bank`, in the
GLOSS line only: never in a spoken line, never in the text sent to a voice.

**The per-turn rule is switched off by default** (the owner's decision,
PR #63: as measured below it earned nothing for its tokens). The rule
(`READINGS_RULE` in `scripts/voice.mjs`: "after each glossed word of two or
more characters (not a whole sentence, not a single character), add its
pinyin…", unconditional so the model need not judge which characters
qualify) goes into a Mandarin session's prompt (adult, kids and drills)
only when the server runs with `LINGO_READING_HINTS=on`
(`READING_HINTS_SWITCH`, `wantsReadings(locale)` in `web/server/hints.ts`).
Off, a Mandarin prompt is byte for byte what it was before there were
hints, as every other language's always is. Reading, checking, storing and
showing a hint do not depend on the switch (`readsHints(locale)`: any
Mandarin session), so another source can feed the same path (ld-668:
the post-session recap supplying readings for kept
phrases).

- **Syntax.** `parseGlosses(text, { readings })` takes a square bracket
  (`[]`, full-width too) at the end of a term that has a Chinese character,
  when the bracket holds letters and no Chinese character, as `reading`
  (raw, unchecked); the term is what stands before it. Only a Mandarin
  session passes `readings`: in every other language, and for round
  brackets everywhere, the term is kept whole exactly as before
  (`東京 (Tōkyō)`, `la vuelta (el cambio)`). The stream reader never hands
  out a GLOSS line, so streaming is unchanged.
- **Checks** (`validateHint` in `web/src/script/zh.ts`, run by
  `settleHints` on the server for every Mandarin reply): a phrase of **two
  or more** Chinese characters (one alone takes no hint: laid over a text
  it would rewrite other words); tone marks, tone numbers or syllables run
  together; `v`/`u:` for ü; one syllable per Chinese character, exactly;
  each a reading that character has (the reader's tables, CC-CEDICT's
  corrections and the frequency ranks; a wrong tone is not one). 一 and 不
  in any tone, a neutral tone on the reader's own syllable and erhua keep
  the app's form; a zh-TW text takes Taiwan's readings. Any reading in use
  passes, the less common ones included (huán for 還, kōng in 抽空, háng in
  第五行: choosing between them is what a hint is for, and it overrides the
  prior's tables and defaults). Only a **marginal** reading (in the
  library's long list and in no CC-CEDICT word: 說 yuè, 樂 yào) needs a
  dictionary word in the phrase that reads the character so; and a hint
  **never overrules a word of the library's dictionary** (銀行 is háng
  whatever the bracket says). The work is bounded: a hint longer than 8
  letters a character is refused unread, each character's candidate
  spellings are distinct and a position that failed is never tried again,
  so the worst case is linear in the phrase (a test holds the step count;
  啊 twelve times against thirteen a's once took a minute), and the tone
  check's route applies its rate limits first and refuses a `reading` over
  240 characters. A hint that fails is dropped silently, the gloss kept
  without it.
- **Kept** only when it differs from what the reader shows, for the phrase
  alone or where it stands in one of the turn's lines (`hintToKeep`): then
  the gloss keeps `reading` in the normal form ("nǐ děi qù"). It is stored
  with the turn (`turns.glosses`, jsonb, no migration), replayed in its
  brackets (`replayReading` lets only plain syllables back into a prompt,
  whatever a client's history says), and written to the phrase when the
  gloss fills the bank (`phrases.reading`, migration 0014; a later gloss
  without one leaves it).
- **Shown.** The transcript lays a turn's kept readings over that turn's
  own lines, only where the phrase stands as a word of its own: between
  the platform segmenter's word boundaries (很重 is not laid into 很重要;
  without a segmenter, only between non-Chinese characters), never across
  a word of the library's dictionary, whose characters keep their reading;
  the longer phrase wins (`withHints`; `useRuby`'s `hints`). The definition
  card's term and the character card opened from it lead with the hinted
  reading (`CharContext.hints`). A bank phrase's stored reading is used the
  same way by the Phrase bank, Practice (the card, the answer, and the tone
  check: `/api/pronunciation/score?reading=`, checked again by
  `validateHint`, ignored when it fails) and the adult picture game's word.
  A stored reading is checked against its text again whenever it is shown
  (each syllable must still be a reading of its character, else it is
  ignored), and editing a phrase's text clears it (`updatePhrase`); a merge
  folds a pending row, which has no text and no reading, into the row
  whose text stands, so nothing goes stale there. Nothing is laid over a
  cloze sentence or a listening card, which hide the words.
- **Log.** One line per turn that had hints, counts only (given, accepted,
  kept, dropped by reason), never the text.

**Measured** (2026-11-21, with the rule's first wording, "a word with a
character of more than one reading"; the unconditional wording now in
`READINGS_RULE` has not been measured; 16 `claude -p --model sonnet --tools ""` runs, 12
with the rule over traditional and simplified scenes steered at 行 長 樂 還
覺 重 著 了 得 地 乾 發 髮 蘋, 4 paired without): 5 of 12 replies carried a
hint, 7 hints in all (0.6 a reply, 59 glosses); 6 passed, 1 was dropped
(one syllable for two characters); **none differed from the reader**, so
none was kept. The model mostly glosses whole sentences, which the rule
leaves alone, and the words it does hint (銀行, 音樂, 快樂, 便宜) are ones
the dictionary settles. The hints add about 3 visible tokens a reply; the
reported output tokens (thinking included) averaged 1,941 with the rule and
634 without, on 4 pairs, too few to say the rule causes it. As measured the
rule earns nothing; the smallest alternative is to drop it from the turn
prompt and have the recap call (one a session, already there) give
readings for the phrases it keeps, through the same checks into
`phrases.reading`.

Tests: `scripts/tests/reading-hints.test.mjs` (syntax, streaming, replay,
checks and their order of authority, the step bound, overlay, what a turn
keeps, the rule text and its switch),
`scripts/tests/reading-hints.http.test.mjs` (turn, bank, Practice, other
languages, kids), `scripts/tests/pronunciation.http.test.mjs` (the tone
check's `reading`), `scripts/tests/db-migration-0014.test.mjs`.

### Uncertain readings (ld-4i2)

The reader is sometimes guessing. When it is, an adult learner sees a quiet
mark on the word, can correct it, and the correction makes later readings
better: for them at once, for everyone once it is confirmed. The recap
call, which runs once per session already, also reads the session's
uncertain words in context.

- **The mark's definition** (`uncertainWords` in `web/src/script/zh.ts`).
  A word is marked when one of its characters meets all of these:
  - its reading came from the frequency prior or the fallback, not from a
    dictionary word, a rule or a person;
  - the character has a second ordinary reading, other than the neutral
    tone of the same syllable;
  - it is not in `CONTEXT_SETTLED` (了的地着吗嘛要给少分几角率扫折, and
    见俩 since ld-7xi: 见 xiàn and 俩 liǎng live only in dictionary words, by
    the simplified form). The reader's context rules settle these characters
    almost always, and marking them made up most of the noise;
  - it is not in a common word (PR #67). Every common word reads as
    CC-CEDICT reads it and is settled (`applyCommon` in zh.ts, after the
    prior, before Taiwan's readings and a person's correction):
    - The list is `web/src/script/zh-words.ts` (`npm run pinyin:words
      [-- --top N] [-- --report]`, `scripts/gen-zh-words.mjs`): wordfreq's
      top **20,000** Chinese words (94% of Chinese word tokens; the next
      10,000 add 2 points, the 30,000 after those under 2 more) of 2–6
      characters with a CC-CEDICT entry, name entries included (长江,
      华盛顿), an entry that only points to another ("see 長沙市") where it
      is the word's only one.
    - A word CC-CEDICT reads two ways stays out of the list: 57 of the
      20,000. 38 of them have a learner's standard reading instead
      (`web/src/script/zh-standard.ts`, our own table): 30 checked by hand
      in the official HSK 3.0 word list (GF 0025—2021; it has no stated
      licence, so it is a reference only: the PDF stays in the gitignored
      `data/freq/hsk/`, and nothing from it is kept but each word's reading
      and the note "HSK 3.0 level N"), and 8 by a stated judgement (结果:
      HSK lists jiéguǒ and jiē//guǒ, the result sense overwhelming; 好玩,
      中式, 较差, 小儿, 禁用, 失调, 大王, not in HSK, the other reading rare).
      Such a word takes its reading over the reader's choice (当天 dàng
      tiān, 恶心 ě xin, 琢磨 zuó mo), in zh-TW only where Taiwan agrees
      (not 便宜, 大夫, 尽量, 恶心, 当天, 当晚, 片子, 琢磨: Taiwan's reading,
      from general knowledge of Taiwan usage, not a checked source), never
      inside a longer word the segmenter splits (好事|者 hào, 便宜|行事 biàn),
      and by its traditional spelling where a character has two (儘量 jǐn,
      盡量 jìn). The other 19 keep the reader's reading and are always
      marked, even where the library's dictionary has the word
      (`UNSETTLED_WORDS`; 同行 tóng háng or tóng xíng), until a person
      settles them; inside a dictionary word (受不了) they are not. Longer
      words holding a table word that the reader misread are rows too,
      read as CC-CEDICT reads them (便宜行事 biàn yí, where the prior's table
      had biàn yi; 京片子, 面恶心善, 空地导弹, 年较差, 日较差, 丫头片子): 转动
      (HSK lists both), 背着, 看好, 同行, 正当, 所长 (HSK lists one, but the
      other is as common in running text: 背着书包, 看好孩子, 正当…时,
      一无所长), and 13 not in HSK (不了, 分子, 教会, 明朝, 总长, 重重, 朝阳,
      供养, 播种, 外传, 倾倒, 散落, 调配). Readings that differ only
      by a neutral tone are one word with both (东西 dōng xī / dōng xi: the
      reader's stands). Not 一行 (a sentence often reads yī háng).
    - **The neutral tone in zh-CN** (ld-azb, owner's decision 2026-11-22;
      `web/src/script/zh-neutral.ts`, `applyNeutral` in zh.ts, written by
      `npm run pinyin:hsk-audit -- --write-neutral`, which needs the
      gitignored HSK working file): a mainland profile shows the neutral
      (light) tone where the official HSK 3.0 list prints it and CC-CEDICT
      has it too (朋友 péng you, 告诉 gào su, 时候, 先生, 意思, 名字): 212
      words. Left out: a syllable the list marks "·" (fù·qīn), a word the
      list prints both ways (地方, 精神, 大意), any word where the two
      disagree, and (PR #71 review: a wrong reading must never be silent)
      the 15 words CC-CEDICT also reads full-tone for another sense, each
      read as before: 东西 (dōng xī, east-west: 东西南北), 买卖 (mǎi mài),
      大方 (dà fāng), 工夫 (gōng fū), 把手 (bǎ shǒu: 门把手), 人家 (rén jiā),
      大爷 (dà yé), 公道 (gōng dào), 说道 (shuō dào, said: 他说道), 上头
      (shàng tóu), 多少 (duō shǎo), 生意 (shēng yì, vitality), 妻子 (qī zǐ,
      wife and children), 本事 (běn shì), 出息 (chū xī). Another 9 words had
      a full-tone entry that is only a variant pronunciation of the same
      word and sense (告诉 故事 金子 管子 早晨 摆设 挖苦 媳妇 世故, checked
      by hand, `SAME_SENSE`): neutral. 东西 alone has a context rule: after
      a cue (买卖拿带吃喝找偷丢没好坏些件样点个么, or the weaker 要有的) and
      before the text's end, punctuation or a particle (了呢吗吧啊呀; after
      a strong cue also 都也很太放给) it is dōng xi (买东西, 什么东西,
      我的东西呢); after a cue with anything else following (公园的东西门
      都开着, 我要东西对称) it stays dōng xī and is marked uncertain
      (`doubt`), never wrong and unmarked; with no cue it is dōng xī as
      before. The rule does not set `Detail.neutral`.
      The table keeps only the word and its reading (CC-CEDICT
      facts, CC BY-SA 4.0, ZH-FREQ-LICENSE.txt), never the list, a level or an
      order. The pass runs after the common words, for zh-CN only (zh-TW
      is unchanged: Taiwan's Ministry of Education dictionary was not
      available as a machine-readable source, and the Taiwan norm is mostly
      full tones), on a segmenter word (or its run) whose syllables are each
      the table's or its full-tone form (also right after a one-character
      verb that opens the segmenter's word, `NEUTRAL_AFTER`: 买东西 is one
      ICU word; a correction is a whole word's, so only one of 买东西 itself
      outranks it there); nothing is settled or marked by
      it, and a hand choice, the shared list and the context rules still
      win (a correction is laid over it after; a rule-changed syllable
      makes the word not match, so it is left alone). A neutral reading is
      never "another reading" of the usual one where applyNeutral set it
      (`Detail.neutral`, only while the syllable is still neutral: a recap's
      suggested reading brings the mark back; `unsureAt`: 前边 qián bian isn't marked; 啊 呀 瘩
      are marked as before), and a reading hint that is only the full tone
      of such a syllable is not kept nor laid over it (`withHints`,
      `hintToKeep`). Checked: the voice swap (`spokenText`, standIn has no
      neutral tone: a neutral syllable is left to the voice), the tone check (the scorer
      reads the reader's reading; a neutral syllable is not judged) and
      Compare mode need nothing; `scripts/tests/zh-neutral.test.mjs`.
      Measured (CC-CEDICT 2026-11-22): the sweep 0 fixed, 0 broken (the
      sweep counts neutral and full as agreeing; agreeing exactly,
      simplified zh-CN 105,007 → 105,361, zh-TW unchanged), PR #63's sets
      words 264/276, framed 260, sentences 72/87 before and after (strictly,
      neutral counted wrong: words 254 → 256), session marks 0.74 / 0.54 per
      100 unchanged, wordfreq's top 20,000 marked 87 / 105 unchanged; 154 of
      the 20,000 read differently (时候, 还是, 朋友, 告诉, 先生, 意思).
    - **Settled words** (ld-l1d; `web/src/script/zh-settled.ts`,
      `applySettled` in zh.ts, written by `npm run pinyin:hsk-audit --
      --write-settled`, which needs the gitignored HSK working file): the
      HSK 3.0 words the reader marked though it read them right, most
      beyond the common words' 20,000 (103 of the 151 between 20,000 and
      40,000 in wordfreq) with a character of two readings (干杯, 难听,
      长跑, 柏树). A word is settled when CC-CEDICT reads it exactly one way
      (its entries, "also pr." and "Taiwan pr."), every row the list has
      for it prints that reading (一 / 不 in their changed tone allowed; a
      "·" syllable is not), the reader reads it so, and no other table has
      it (common words, standard readings, `UNSETTLED_WORDS`; a
      neutral-tone word only with its neutral tone in: 不由得, 挑剔). zh-TW
      too only where CC-CEDICT has no other Taiwan reading, for the word or
      for any of its characters in any sense (PR #73 review: CC-CEDICT
      often gives it on the character's entry only: 識 shì, so 似曾相識
      xiāng shì; 貯 zhǔ; 行 xìng, conduct, so 品行; 差 chā; unsure is zh-CN
      only, since in zh-TW a kept mark costs little), and the reader reads
      every traditional spelling so: 30 words are zh-CN only (柏树 Taiwan
      bó, 不由得 and 挑剔 full-toned there, 长 zhàng in 长跑 and nine more,
      劲 jìng in six, 行 xìng in four, 难听, 贮藏, 似曾相识 …), and five
      marked only in zh-TW are left out (差点儿, 差一点儿, 吃喝玩乐, 素不相识,
      纵横交错). Left marked by hand: a verb with 着
      (挨着: 挨着打 ái) and `PARSED_OTHERWISE`, words a sentence may parse
      otherwise where the segmenter still bounds them: 得手 (你得手洗衣服
      děi; ICU makes 你|得手|洗衣服), 得力 (你得力挺他), 管教 (他管教数学
      jiāo), 去处 (去处好关系 chǔ), 长足 (猪长足了膘 zhǎng), 空想 (有空想想
      kòng), 要强 (不要强人所难 qiǎng), 倒卖 (你倒卖了不少 dào). 133 words
      (3.1 KB; widening the common words to wordfreq's top 80,000 instead
      would be 8,567 words, 130 KB, with no HSK check).
      `applySettled` runs last, after the corrections, and changes no
      reading: it only sets `settled` on a run between word boundaries of
      the segmenter (one of its words, or several where it splits the word
      even alone: 长|跑; a word it keeps whole alone but splits here is
      another parse, left alone), cutting no word of the library's
      dictionary, written in one of its spellings, whose every syllable
      already reads as the table's, with no correction, suggestion or
      check (`fixed`) and no doubt on it. So a hand choice, the shared
      list, the recap's suggestion (still marked), giveBack's 还, the
      context rules, zh-standard.ts, `UNSETTLED_WORDS` and the neutral
      table all go first; hints are untouched (`withHints` reads `dict`).
      Measured (CC-CEDICT 2026-11-22): the HSK audit's marked words 153 →
      27 (zh-CN), 167 → 68 (zh-TW, CC-CEDICT's traditional spellings); the
      sweep 0 changed in every script; on the session corpus, PR #63's
      word, framed and sentence sets, wordfreq's top 20,000 and every HSK
      word alone and in six frames, in both scripts, no reading changed and
      no mark was gained; every lost mark sits on a settled word read as
      the table reads it (top 20,000 marked 88 / 106 → 88 / 105: 氾濫;
      session marks unchanged); `scripts/tests/zh-settled.test.mjs`.
    - Reduplicated words read alike: a doubled character takes the first
      one's tone (狗狗, CC-CEDICT gou3 gou1, is gǒu gǒu), or the neutral tone
      where CC-CEDICT gives the second one (妈妈 mā ma, 谢谢 xiè xie, 星星 xīng
      xing, 看看 kàn kan), never a mix. `WORD_SKIP`'s words (喳喳, 懒洋洋, 宏碁:
      CC-CEDICT's reading isn't the everyday one) keep the reader's reading,
      settled.
    - Stored only where it does something: 2,827 words (63 KB, 29 KB gzip)
      that the reader alone reads otherwise in either script or with a
      character of two readings; the other 12,608 read the same without it.
      A simplified character written for two traditional ones (发: 發 / 髮)
      names the word's traditional spellings, so 散髮 is no 散發 sàn fā.
    - It applies where a word stands between word boundaries of the
      segmenter (ICU splits the traditional 再|見), cuts no word of the
      library's dictionary, and the reader agrees: a syllable read as
      CC-CEDICT reads it (or toned where CC-CEDICT has the neutral tone)
      stays, a character of one reading that nothing settled takes
      CC-CEDICT's, and any other difference (a character of two readings
      the prior or a rule chose: 当 dāng in 我不当老师, 还 hái in
      我还给你做饭) leaves the word to the reader.
    - Measured: of wordfreq's top 1,000 / 5,000 / 20,000 words read alone,
      5 / 23 / 199 are marked in simplified (before: 5 / 38 / 290) and 5 /
      22 / 207 in traditional (before: 6 / 39 / 300); what is left is
      mostly words CC-CEDICT reads two ways and phrases it has no entry
      for (一场, 更好, 很难, 长时间). With the standard readings: 1 / 14 /
      180 (simplified), 1 / 14 / 191 (traditional). On CC-CEDICT's 110,382 headwords
      (`pinyin-sweep.mjs`) it changed only neutral tones of doubled
      characters (谢谢, 星星, 看看, 太太, 娘娘, 泡泡 …), none broken; PR #63's
      word and sentence sets unchanged (263/276, 70/87).
    - **The HSK 3.0 audit** (ld-7xi, `npm run pinyin:hsk-audit`,
      `scripts/pinyin-hsk-audit.mjs`; run by hand, no test needs it): every
      word of the list read alone and compared with the printed pinyin,
      then CC-CEDICT. The list's rows are a gitignored working file
      (`data/freq/hsk/hsk-words.tsv`), made by `--import` from the text
      copy in the MIT-licensed HSK-official-Query-System (the official
      query system's data), checked against the scanned PDF by hand: 100
      random rows re-read from the page images, all matching, and every
      row in disagreement, which found two rows the text copy has wrong
      (4/338 汇率, printed as 会; 1/224 妈妈∣妈), corrected in a gitignored
      `hsk-fixes.tsv` beside it. 11,092 printed rows are 11,131 words
      (variants, optional parts and examples taken apart).
      - Of 9,468 words of two or more characters, 9,450 agreed (99.81%)
        before the fixes: exactly, or by a convention we keep: 一 and 不
        in their own tone (the list prints sandhi, 不客气 búkèqi); 儿 as ér
        or erhua r; and **the neutral tone**: the reader kept a
        character's full tone where the list prints the neutral one (293
        syllables, 232 of them neutral in CC-CEDICT too: 告诉 gào sù,
        东西 dōng xī), as the common words do (PR #67: only doubled
        characters took CC-CEDICT's neutral tone), and the list's full
        tone where the reader has the neutral one (4). Since ld-azb zh-CN
        shows the neutral tone where both print it (the neutral-tone table
        below): the 232 became 19 and the 293 became 77.
      - 18 disagreed. Reader bugs, fixed as zh-standard.ts rows ("HSK 3.0
        level N"): 倒是 dào shì (was dǎo), 待会儿 dāi (was dài; zh-CN only,
        Taiwan reads dāi huǐ r), 说干就干 gàn (was gān); 定为 wéi is the 为
        context rule's (below). The list prints both readings, the reader
        has the other: 倒车, 转动, 结果. Two readings in use, the reader's
        kept: 所长, 正当, 一行 (already left to the reader), 为人 (as
        common wèi rén in running text, marked), 一晃 (yíhuàng in the list,
        yī huǎng in CC-CEDICT: now in `UNSETTLED_WORDS`, marked), 都会
        and 穿着 (dōu huì and chuān zhe far more common than the list's
        dū huì and zhuó), 尽可能 and 大都 (both standard), 出血 and 献血
        (the list's colloquial xiě; CC-CEDICT xuè). After: 9,453 (99.84%).
        倒是 applies between word boundaries only (摔倒|是, 颠倒是非 stay
        dǎo), and not after 不 (`notAfter`: ICU cuts 他不|倒是, where 不倒
        may be the word; left to the reader, marked).
      - Single characters (1,663) are counted apart: alone a character
        takes its most frequent reading and the list prints one row a
        sense, so the 74 that differ are its other senses (还 huán, 长
        zhǎng).
      - zh-TW (CC-CEDICT's traditional spelling): 126 differ by Taiwan's
        reading (星期 qí, 危險 wéi, zh-standard.ts rows kept out of zh-TW),
        none otherwise; nothing changed for zh-TW.
      - 189 of the words were still marked, most read right: erhua words
        (男孩儿, 一下儿: 儿 read ér) and words beyond the common words' top
        20,000 with a character of two readings (干杯, 难听, 长跑). With
        the context rules (below): 154, and 9,454 agree (99.85%; 定为
        wéi). After the neutral tones, 153; with the settled words
        (above, ld-l1d), 27.
    - **Context rules** (ld-7xi, `CONTEXT_RULES` and `contextRules` in
      zh.ts, after `giveBack`; with the shipped prior only, like the
      common words): common phrases CC-CEDICT has no entry for (一场, 更好,
      很难) stayed marked, a character of two readings in them read by
      default or the prior and nothing settling it. Each rule reads one
      character by a neighbour and settles it, never where a dictionary
      word, a table word, an earlier rule or a doubt settled it, and a
      person's correction still outranks it. A rule holds only where it is
      sure: where the other reading may be meant, the word stays as read
      and marked, never traded for an unmarked wrong reading (PR #69
      review: the kids' voice would speak it):
      - 更 gèng before a character; after a degree word
        (很太最更较挺真好超蛮极过) 难 nán (and after 不), 长 cháng (and after
        多 closing a question: 有多长, not 多长了一颗牙), 强 qiáng, 差 chà, 累 lèi (and after 不), 重 zhòng; 长 cháng
        before 时 (长时间), zhǎng after an institution (警长, 馆长; not
        before 期久度短远寿达年, and not 所: 一无所长);
      - a measure word after a numeral or 这那哪每各此该本首某何多: 场
        chǎng (not before weather, an illness or a fight a character or
        two on, 一场雨, 一场大雪, 一场战争: cháng in the dictionaries,
        left marked; HSK 3.0 lists 场 chǎng only), 种 zhǒng, 片 piàn, 处
        chù, 扇 shàn, 圈 quān, 曲 qǔ, 只 zhī (after 这那哪每 only when no
        verb follows: 这只是, 这只说明 stay marked); 只 zhǐ before a verb or
        modal (只会, 只想, 只不过) only at a clause's start or after a subject
        or an adverb (我只, 他们只, 也只): after a verb or 了 it may be the
        measure word with 一 dropped (我买了只会说话的鸟 zhī), marked; never
        before a noun (只身, 独具只眼 zhī);
      - 为 wéi after 转定题实图结化译选 standing as a word by itself (被定为,
        转为; not 一定|为你, 决定|为我们);
      - 数 shù before 十百千万亿个名次年月 (数千, 数十年), not after a person or
        来去再先 (我数十下 shǔ), nor before 日 (数日子);
      - 儿 r closing a word after one of `ERHUA_AFTER` (男孩儿, 一下儿,
        哥们儿, 今儿个; not before 们: 这些孩儿们 stays marked): characters an erhua 儿 follows and no 儿 the child
        does in CC-CEDICT (not 男儿, 健儿, 幸运儿, 托儿所);
      - 量 liàng closing a run after a word of two or more characters
        (销售量, 工作量), not after a person, a pronoun or one-character
        word, nor a word after 让请帮叫给由被替, where it is the verb
        (你帮我量, 医生来量, 你自己量, 让老师量 stay liáng, marked), nor 丈量,
        称量, 车载斗量; liáng before 一下; 冲着 chòng, 载有 zài, 处以 chǔ, 降
        jiàng before 到至低, 干 gàn before 过 (never 乾), and before 得 only
        where the text writes 幹 (simplified 干得 may be 乾, dry: 衣服干得很快
        stays marked), 行 xíng closing a phrase after 就都才也 (就行了).
      Measured, each rule kept only if it broke nothing: on CC-CEDICT's
      headwords, compared strictly (儿 r is not ér), 只 zhǐ fixed 2, 儿 r
      270, 量 liàng 24 (both scripts; 48 before the review narrowed it), none broken (the first versions
      broke 22 只 idioms, 135 儿 words and 8 量 verbs, and were narrowed
      until none did); the other rules never touch a headword (a dictionary
      word settles them). The sweep: 13 fixed, 0 broken (24 before the review). PR #63's sets:
      words 263 → 264 (冲着; framed 259 → 260), sentences 70 → 72 (只不过是
      ×2), none worse. On Tatoeba's 89,325 Mandarin sentences (CC BY 2.0,
      a gitignored download) they read or settle about 2,500 characters; a sample of each
      rule read by hand found only 为 wrong (一定为你, 决定为我们, before the
      word-boundary condition). Of wordfreq's top 20,000 words read alone,
      marked in simplified 191 → 88 and in traditional 202 → 106; of the
      157 marked that CC-CEDICT has no entry for, 96 are now settled, every
      one read right (checked by hand), and 61 stay marked (为名, 背上,
      场上, 一卷, 干得: two readings a neighbour can't tell); none newly
      marked.

  The unit marked is the segmenter's word. A single character joins the
  word after it (得去, 长着, 倒车), or the word before when there is no next
  word or the next word starts with a function word (有点干; 他量, not
  量很). A word with no Chinese neighbour, or one longer than 8 characters,
  is not marked.
- **Measured** (2026-11-21, `scripts/tests/reading-marks.test.mjs`, about
  100 hand-written dojo-master lines across 10 scenes,
  `scripts/tests/zh-session-corpus.mjs`; not the real database).
  - With every character of two or more usual readings marked: 9.2 marks
    per 100 words.
  - With the definition above, before the common words: 1.80 per 100 in
    simplified (17 in 946 words) and 1.63 in traditional (15 in 921); 教练,
    当然 were about a third of them. With them: 1.37 per 100 in
    simplified (13) and 1.19 in traditional (11), the same after
    the 20,000-word list (PR #67). With the context rules (ld-7xi):
    **0.74 per 100 in simplified** (7) and **0.54 in traditional** (5);
    the test holds both under 1. content/'s two First steps scenes went from 3.64 per 100 (2
    in 55 words, both 再見) to 0.
  - Marked now: 挑一个, 长一点, 有点干, 自然干 (长时间, 太长, 量一下 and 就行
    settled by the context rules); and real misreadings it catches: 你得去 / 我得走了 (dé for děi), 问得, 得很 and
    得严重 (dé for de), 长着 (cháng for zhǎng).
  - 还 before 钱 / 书 / 你 (`giveBack`, PR #67 reviews): read huán only
    where the phrase ends there (the text's end, punctuation, 了吗吧呢啊,
    给, 的时候, a number: 我还钱, 你还书了吗, 我还你钱, 还钱三百); anywhere
    else left hái and marked whatever its ranks say (`doubt`: 他还书包里,
    我还钱不够, 他去还书店, 我还钱包), with the mark on 还 and what follows,
    never ICU's 我还. Never 还给 (as often 还 hái + the preposition 给:
    我还给你做饭) and never inside a dictionary word.
  - Not marked: the dictionary words 银行, 第五行 (in most lines), 一行人
    and, in simplified, 抽空.
  - The adversarial `EVERYDAY_SENTENCES` set, written to trip the reader,
    marks 8.8 per 100 (CN) and 7.8 (TW).
  - Revert check: emptying `CONTEXT_SETTLED` gives 8.67 per 100 and fails
    the rate tests.
- **Where it shows**: for adults and, since ld-0mn, for kids learners too
  (§Kids: marks and resolving, below, for the wording and where the control
  is). It shows wherever pinyin or zhuyin is shown: the
  transcript, the Phrase bank, Practice's answer sides and the recap. The
  mark is not colour alone: a dotted line under the reading (`ld-ruby-unsure`)
  and an accessible label ("reading uncertain in 得去, check it"). Where the
  text is not already a button, the mark is a button (`check`) that opens
  the character card.
- **The control** (`web/src/components/ReadingFix.tsx`, on the character
  card under the character's readings; also in the recap's "Readings to
  check"). It works on the word holding the tapped character (`wordAt`).
  - **This reading is wrong** offers each character's real readings
    (`charReadings`), one syllable at a time.
  - **This is right** confirms the reading shown. When that is the
    reader's own reading, nothing else changes. When it is not (it is a
    recap's suggestion), it goes to the shared list like a correction: the
    learner's vote, the same one as their recap's.
  - Only a choice made by hand ranks as the learner's own. A recap that
    agreed with the reader only clears the mark (`checked`, below the
    shared list), so a reading people settle later still reaches them.
  - The choice is saved through `POST /api/readings` (`learner: true`;
    a kids learner's grown-up too, since ld-0mn; a language other than Mandarin 400; the word and reading
    checked by `validateCorrection`: 2–8 Chinese characters, one real
    reading per character).
  - It is kept per language profile, keyed by the word's simplified
    spelling (`reading_corrections`, docs/DATA.md §Mandarin readings), so a
    word that is not in the bank is handled the same way: no bank phrase is
    made for it.
  - Every bank phrase holding the word is read again with it, and
    `phrases.reading` is set where the reading changed. A word a person
    settled takes their reading over what the phrase stored (a hint, or a
    recap's reading). A phrase that reads as the reader's own again stores
    none.
  - The browser lays the learner's list over every text at once
    (`setCorrections`). A corrected or confirmed word loses its mark.
- **Ranks** (`applyCorrections`, after the reader's own rules):
  1. the learner's own choice;
  2. the shared list's active entries;
  3. the library's dictionary words;
  4. the prior.

  A recap's suggestion for this learner is laid over the prior but stays
  marked. A correction applies only as a whole word: its edges must be
  segmenter word boundaries, never inside a longer word; with no segmenter, the edges must be at non-Chinese
  characters. ICU joins a pronoun to the character after it where no
  word stands (我還|書, 我还|你|钱), so after a pronoun that begins a piece
  the reader knows as no word (`looseStarts`: not in the library's
  dictionary, the prior's tables or the common words), the boundary is
  opened: a 還書 correction applies in 我還書. Only there: opening every
  unknown piece let the prior's words fire inside real words (五行 in
  第五行, 局长 in 公安局长时间). A correction still ends only at a word
  boundary, so 还书 never applies in 他还书包 (书包 is one word). The
  CC-CEDICT sweep moved one reading, 还书 / 還書 (hái → huán) in all three
  readings, and broke none; PR #63's everyday sets went from 261 to 263 of
  276 words (还书, 还钱) and stayed at 70 of 87 sentences. A reading hint (§Reading hints) never overrides a
  word settled by a person.
- **The shared list** (`shared_readings`, `scripts/db/sharedReadings.ts`;
  docs/DATA.md §Mandarin readings). It is install-wide and holds a word, its
  reading, a scope (`all`, or `tw` for a Taiwan-only reading), a status and
  a source.
  - An admin's correction is active at once.
  - A learner's or a recap's is a suggestion, each a vote of one user
    (`shared_reading_votes`): a recap's is its session owner's, so a
    learner agreeing with the recap of their own session is one vote (their
    own lines can steer that answer). It becomes active when an admin
    confirms it, or when two different users have voted for it, at least
    one of them by hand: two recaps are one model on one prompt, one
    source. A disabled user's vote doesn't count. A kids session's recap
    votes for nothing (it settles the child's own marks only).
  - A user adds at most 50 votes a day (`MAX_DAILY_VOTES`, counted under a
    lock on the user's row); past it their corrections are still theirs
    but reach no one else, and the card says so (`shared: "limited"`).
  - A reading already active is never touched by a vote (its
    `updated_at` is the browsers' cache version).
  - The browser fetches the active list once a page
    (`GET /api/readings/shared`, with an ETag and a 304), never per word.
  - The admin page is the menu's **Shared readings**
    (`SharedReadingsView.tsx`, `/api/readings/admin/*`, all
    `auth: "admin"`). It offers confirm, remove, the count of readings the
    list changed in the last 30 days (`shared_reading_uses`, counted per
    session at its recap) and a YAML or JSON export. The export holds only
    words, readings and scopes, never who suggested them.
- **The recap reads them** (`web/server/extraction.ts`, pure parts in
  `scripts/extraction.mjs` and `web/server/readings.ts`).
  - For a Mandarin session, `uncertainInTranscript` collects the dojo
    master's uncertain words: never the learner's, and none that a person
    already settled for this learner. That is at most 12 words
    (`MAX_RECAP_READINGS`), each with the line it came from.
  - The recap prompt gains a `readings` field, a rule and a "WORDS TO READ"
    list. With no words, or in another language, **the prompt is byte for
    byte what it was** (a test).
  - Each answer is checked by `validateHint`, or it is dropped. A syllable
    written without a tone keeps the character's neutral reading where it
    has one (问得 "wèn de" differs from the reader's wèn dé and never
    confirms it).
  - A syllable written without a tone is accepted only where the word has
    that neutral tone there (`neutralsHold`, PR #68 review): the character
    has it (的, 着, 得 de), it is the reader's own reading in the line
    (便宜 pián yi), or the word read alone has it (the dictionary, the
    common words, doubled characters: 看看 kàn kan, 妈妈 mā ma). Else the
    answer is dropped: 長長 "zhǎng zhang", 还钱 "hai qian" and 长长 "zhang
    chang" settle nothing. This holds for every recap, adult or kids, and
    for the kids session check.
  - An answer that **differs** from the reader becomes this learner's
    suggestion: shown, still marked, and never replacing a choice made by
    hand. It also becomes the shared list's suggestion and updates the
    reading of the learner's bank phrases that hold the word.
  - An answer that **agrees** confirms the word for this learner.
  - The card shows **Readings to check**, the words still uncertain, each in
    its line with the same control. Adults only: a kids learner's recap may
    settle readings, but the child is shown none.
  - Live turns are unchanged.
  - One log line per recap gives the counts only.

**Measured, the recap** (2026-11-21). The runs used the app's own prompt
and checks with `claude-sonnet-5-5`, `--tools ""`. There were 10 runs: 8
with words to read and 2 paired baselines without. The transcripts were
hand-written and seeded with 还书, 你得去, 倒车, 一宿, 长着, 穿着, 一行, 还钱,
第五行 and 抽空, in four scenes, each in simplified and traditional.
- 26 words were offered and 26 answered. All 26 passed the checks; none
  were dropped.
- **14 differed from the reader, and all 14 are right** (CC-CEDICT and
  plain usage): 得去 děi qù ×4, 倒车 dào chē ×2, 一宿 yī xiǔ ×2, 长着 zhǎng
  zhe ×2, 问得 wèn de ×2 and 得很 de hěn ×2.
- The 12 that agreed are right too (第五行 háng, 有点干 gān, 停车场, 很长).
- Before the neutral-tone fix, validateHint had snapped "wèn de" to the
  reader's dé, which would have confirmed 4 wrong readings. That is fixed
  and has a test.
- The seeds that weren't asked about: 还书 and 还钱 (huán is rare, so not
  marked), 穿着, 一行 and 抽空 (settled by the dictionary).
- Cost: about +500 to 600 prompt characters and about +250 input tokens
  (3,284 → 3,552 on average, against the 2 baselines). The runs cost about
  1.4¢ each, against 1.6¢ for the baselines: output tokens vary more
  between runs than the readings add.
- **It earns its place.** In these sessions it corrected the reader's two
  most common errors (得 as dé, and 长 or 倒 by meaning) without anyone
  tapping anything.

Tests: `scripts/tests/reading-marks.test.mjs` (the definition, the rate,
ranks, whole-word application, `validateCorrection`, `wordAt`),
`scripts/tests/readings.http.test.mjs` (the routes, admin 403s, suggestion
→ active, export, stale_learner, kids), `scripts/tests/recap-readings.test.mjs`
(the prompt unchanged, parsing, judging),
`scripts/tests/recap-readings.http.test.mjs` (the recap end to end, kids,
other languages), `scripts/tests/db-migration-0015.test.mjs`.

### Saying the settled reading (ld-0mn)

A word whose reading a person or a checked answer settled is shown right,
but a voice reads characters, not our reading, and may say the other one.
So the text sent to the voice (never the text shown or stored) has the
settled word's at-risk characters replaced by **stand-ins**: common
characters with exactly that one reading (还钱 hái qián is sent as 孩钱).

- **Measured** (2026-11-21, ElevenLabs `eleven_v4` with a native voice, and
  Azure; each clip judged by Azure pronunciation assessment against the
  target reading, per syllable, and its tones by the local scorer on
  Azure's timings; Scribe was dropped as a judge, it writes back the
  original characters). The baseline voice read 7 of 8 words right by
  context (还钱 and 还书 huán, 你得去 děi, 长着 zhǎng, 一行字 háng, 同行
  tóng xíng, 重新 chóng; 着急 inconclusive). Forcing the other reading
  (同行 háng, 得去 dé, 长着 cháng, 还钱 hái, where each default said the other):

  | Approach | Result | Cost and state |
  |---|---|---|
  | (a) homophone stand-ins in the app | ElevenLabs 4/4 (100 each, tones right), Azure 2/2 | none; every provider, `say` too (not measured) |
  | (b) ElevenLabs alias dictionary | not available: the key lacks `pronunciation_dictionaries_write` (401) | remote dictionaries to keep in step |
  | (c) eleven_v4 IPA `<phoneme>` | inline tags 2/2 (得 dé, 还 hái); dictionary form as (b) | ElevenLabs only |
  | (d) Azure SSML `sapi` phonemes | 4/4 (the baseline scored 12–66 against the target) | Azure only |

  **Chosen: (a)**, the cheapest that works everywhere. Its limit: a
  syllable with no stand-in (děi; a neutral tone) is left to the voice,
  which read those right by context in the measurement. (c) and (d) work
  as a fallback for them (bead ld-f6e).
- **The table** (`web/src/script/zh-homophones.ts`, generated by `npm run
  pinyin:homophones`, `scripts/gen-zh-homophones.mjs`): per script, a toned
  syllable's stand-in is a character of GB2312 level 1 (simplified) or
  Big5's common set (traditional) with a wordfreq frequency of at least
  1e-5 whose every reading (the reader's ranks and rare ones, and its
  dictionary readings) is that one; checked by a test. 605 syllables in
  simplified and 508 in traditional have one.
- **What is swapped** (`spokenText` in `web/src/script/zh-speech.ts`,
  server-only): only a word a person, the shared list or a checked answer
  settled (`fixed` mine, shared or checked; never a recap's suggestion to
  an adult, never the reader's guess), only as the whole word the
  correction applies to (never inside a longer word: 还书 is not touched in
  他还书包), and only its characters at risk (more than one usual reading,
  or the settled one not the usual or not the reader's own: 同行 tóng háng
  sends 同航).
- **Where**: `spokenFor` in `web/server/readings.ts`, on `/api/voice/speak`
  (the target-language text only) and `outsideClip` (Practice, the picture
  game, the character card's sounds). The audio cache key is made from the
  text sent, so a clip made before a word was settled is never served for
  it. One log line counts the swaps, never the words.

Tests: `scripts/tests/zh-speech.test.mjs` (the table, whole words only,
what is swapped), `scripts/tests/voice-settled.http.test.mjs` (the routes,
another learner, the cache key).

### Kids: marks and resolving (ld-0mn)

A child must not learn a word said wrong, so a kids learner's uncertain
readings are shown and, above all, resolved.

- **The mark.** A kids learner's own views (the transcript, the recap,
  the character card) show the same dotted underline, labelled
  "pronunciation being checked" (title and accessible name), with nothing
  to press: the child's views offer no control (`useCheck` gives none).
- **The grown-up's side is the Phrase bank** (the child never manages the
  bank; the picture controls are there already). Its `ScriptContext` has
  `grownUp`, so a mark there is a button that opens the character card
  with the correction control, worded for the grown-up ("please check it
  before your child learns it"). `POST /api/readings` takes a kids
  learner's grown-up's choice (it was a 403). It stays that learner's own,
  like a kids recap's: it casts **no shared vote**, even on an admin's
  login (PR #68 review).
- **Words waiting for a pronunciation check**, a section of the kids Phrase
  bank (`GET /api/readings/waiting`, `learner: true`): the bank's words
  still uncertain, each in its phrase with the control. Such a word is
  **kept out of the picture game** (and so out of a kids learner's
  Practice) until it is settled by the session's check, the recap, the
  grown-up or an admin's shared entry (`settledForKids` in
  `web/server/readings.ts`; its picture is still drawn meanwhile). The
  picture game's not-ready note says how many words are held back
  (`heldForReading` in the game's status).
- **For a kids learner a checked answer settles the word**: a recap's or
  the session check's answer, agreeing or differing, is stored `confirmed`
  (`checked`, below the shared list and the grown-up's hand), with which
  call settled it (`checked_by`: `session` or `recap`). The adult rule (a
  differing answer stays a marked suggestion) is unchanged. A kids recap's
  `suggested` rows from before this change are not settled after the fact:
  they stay waiting.
- **Checked by the program**, next to the waiting words in the kids Phrase
  bank (`checked` in `GET /api/readings/waiting`): each word the program
  settled, its reading, during a session or by a recap, and when. **This
  is right** makes it the grown-up's own (a hand choice); **This reading
  is wrong** opens the control; **Back to waiting** (`POST
  /api/readings/back`) removes the program's reading, so the word is
  uncertain again, listed as waiting and out of the game. A hand choice is
  never removed there.
- **Settled during the session** (`web/server/sessionReadings.ts`). After
  each turn of a kids Mandarin session with a saved conversation, the dojo
  master's new uncertain words (never what the child said) go to **one
  tool-less `claude-haiku-5-5` call per batch** (at most 12 words, each
  with its line), in the user's background paid slot, after the reply is
  out. Each answer is checked like a recap's (`judgeRecapReadings`) and
  stored like a kids recap's (`reading_corrections`, source `recap`; no
  shared vote). At most `READING_CHECK_DAILY` (20) calls per language a
  day, counted from `reading_check_calls`, written as each call starts
  (docs/DATA.md). A word is asked once per conversation; a busy slot
  leaves the words for the next turn. The Go tab reads the readings again
  after each kids turn and 15 s later, so a settled word loses its mark
  and the voice says it settled from the next line on.
- **Measured** (2026-11-21, the server's own prompt, model and checks; 6
  `claude -p` runs: 3 hand-written kids scenes (park, shop, bedtime), 7–8
  dojo-master lines each, in simplified and traditional):

  | Set | Uncertain words | Settled | Right |
  |---|---|---|---|
  | park CN | 5 (数一数, 一只, 两只, 三只, 系好) | 5 | 5 (shǔ yī shǔ, jì hǎo) |
  | park TW | 1 (數一數) | 1 | 1 |
  | shop CN / TW | 1 each (得给 / 得給) | 1 each | 1 each (děi) |
  | bedtime CN | 2 (长长了, 一只) | 2 | 2 (zhǎng cháng le) |
  | bedtime TW | 1 (長長) | 1 | 0: "zhǎng zhang" (the second is cháng) |

  11 asked, 11 settled, 10 right against CC-CEDICT and standard usage. The
  wrong one passed the checks then because a toneless syllable was
  allowed any reading of its character; with `neutralsHold` (above) the
  same 11 answers, judged again, keep the 10 right ones and drop only
  長長. Latency 2.2–4.9 s; about 3,300 input tokens
  (mostly cached), 38–548 output; about $0.002 for all six. Haiku held up,
  so Sonnet was not needed.

Tests: `scripts/tests/kids-marks.test.mjs` (the real components rendered:
the mark and its label, no control in a child's view, the control on the
grown-up's side), `scripts/tests/kids-readings.http.test.mjs` (the
background check validated, capped, the child's words left out, no shared
vote, the voice after it; the game keeps an unsettled word out until it
is settled, an adult's game as before),
`scripts/tests/db-migration-0017.test.mjs`.

### Streaming the reply (ld-erp)

A whole reply takes about 4 s to write; the Go tab no longer waits for it.
The turn runs `claude -p --output-format stream-json --verbose
--include-partial-messages` (still `--tools ""`: no tools; `-p` refuses
stream-json without `--verbose`, and text arrives in pieces only with the
partial messages). `scripts/claude.mjs` `streamJsonReader` reads the text
deltas as they come (thinking and anything a subagent says are left out);
the last line is the same result envelope `--output-format json` prints,
so a run succeeds and fails exactly as before, and the stored reply is
still the envelope's whole text.

- **Which lines go out early** (`scripts/voice.mjs` `replyStream`, pure):
  only complete text lines are read, through `parseVoiceReply` itself. A
  line is final once a later one has started (a tag or a timing mark: only
  an untagged line continues the line before it), and the last spoken line
  once a `GLOSS:`, `CHOICES:` or `STAGE:` label appears after it (those come
  after the speech; the label counts while the rest of its line is still
  being written). So the first line goes out as the second begins, not
  when the reply ends. A one-line reply with no GLOSS is final only at the
  end (it could still be continued) and goes out as JSON, as before. Each
  line goes out with the CAST notes so far, so a new person's voice is
  drawn before their line plays.
- **Transport**: SSE on the same `POST /api/voice/turn` (through `wrap()`
  as ever), asked for with `Accept: text/event-stream`. The stream opens
  with the first final line, so everything that fails before it (a stale
  learner, an ended conversation, a failed run, the lock) is the usual JSON
  error with its status. Then: `line` events `{index, line, castNotes}`, and
  one `reply` (the whole `VoiceTurnReply`, stored first, as before, under
  the lock) or one `error` `{error, status, code?}`. A request without the
  header gets plain JSON (the tests, any other caller). Should a malformed
  reply make the streamed lines differ from the whole reply's (a spoken line
  after GLOSS), the reply's lines stand and the server logs it; the browser
  plays on from where it is. Known gap: unlabelled spoken text after a
  GLOSS line continues the last line in the whole parse, after that line
  was already spoken, so the transcript can show words the learner never
  heard.
- **Voice draws**: each line's CAST notes can start a draw mid-reply; they
  go out one at a time (§Paid calls at once), and a line waits for its
  person's draw, queued or out.
- **LOOKUP**: a LOOKUP before any line went out holds the run's lines back
  and reruns as before; the rerun's lines stream. A LOOKUP after lines went
  out can't take them back: the reply stands, the lookup isn't run (as one
  in a rerun isn't), and the turn row records `lookup: {query, late: true}`.
  A rerun that fails after its first lines went out fails the turn (an
  `error` event) instead of falling back to the first reply.
- **Stop** (or a reload, or leaving the page) closes the request; the
  server kills the run's process group, as it always did, and the lock is
  free once it has seen the close and the run has died. A message sent
  meanwhile can get there first and is a 409 `turn_running`: the page that
  dropped the turn sends it again for up to 3 s (`web/src/turnResend.ts`,
  ld-x8l); another tab's turn is refused as ever. Lines heard from a stopped or failed turn leave the
  transcript: nothing of it was stored.
- **The Go tab** (`VoicePanel` `runTurn`, `playLines` with a `LineFeed`):
  the first line shows and starts speaking at once; later lines join the
  queue as they come (each line's audio is still fetched one part at a time
  under the paid slot of 2, and the next one ahead). When the reply lands
  it replaces the streamed entry (glosses, choices, stage) and playback goes
  on to its last line. Leaving Go mid-stream silences the lines but not the
  turn: it lands and is offered as "▶ Play the reply", as a reply still
  being thought is. A replay mid-stream doesn't touch the turn either
  (§Playback).
- **Not done**: ElevenLabs' streaming speech endpoint. A line's audio is
  still fetched whole; the gain here is not waiting for the rest of the
  reply.

### Pace: the `<slow>` mark (ld-9gz)

"Slowly" used to be only a word: the prompts asked the dojo master to say a
word slower, it said it would, and the line reached the provider as plain
text at the voice's one speed. Now the pace is a mark the model sets and the
app honours.

- **The mark.** `<slow>…</slow>` around a word, a phrase or a whole line;
  only what is inside is spoken slower. It goes **outside** `<t>` when both
  apply (`<slow><t>por favor</t></slow>`), and one span may hold both
  languages. The parser treats the two marks as independent switches, so
  the other order (`<t><slow>…</slow></t>`) parses the same; `<slowly>` and
  stray spaces are the same mark; an unclosed one runs to the end of its
  speaker's line and never into the next speaker's. The mark is asked for
  after the speaker tag; one written before it (`<slow>CHARACTER-M: …`,
  `<t>NARRATOR-F: …`, `<slow><pause 1> NARRATOR-F: …`) is taken off the
  front and carried onto that line's words, so the tag is still a tag and
  never spoken. Known limit, left as is: a spoken line that really contains
  the characters `<slow>` or `<t>` (`a<slow>b`) is read as the mark. A slow piece is a
  segment with `slow: true` (`VoiceSegment`); a normal one has no such key,
  so lines stored before the mark are already in today's shape and there is
  no migration (a turn's `lines` are jsonb). A change of pace starts a new
  segment, as a change of language does: one synthesis call has one pace.
  `replyStream` reads through `parseVoiceReply`, so streamed lines carry it
  identically; `markedText` puts it back in the replayed history (one
  `<slow>` per run, outside the `<t>`), and `cleanHistory` keeps the flag
  only when it is `true`.
- **The rules** (the voice adapter, every mode and drills): only text inside
  `<slow>` is slower; use it whenever you say you are slowing down, model a
  word slowly, or your instructions ask for slow speech; never say something
  is slow without it. **Session-wide pace is the model's, not server
  state**: when the learner asks to slow down (the "Slow down" choice, a
  `[direct]` request), it wraps everything it says in the target language
  from then on, and its own replayed turns (marks included) are how it
  knows it is in that mode. Units and both drill frames that ask for slow
  speech point at the mark.
- **Speaking it.** The browser sends `pace: "slow"` with a slow piece to
  `/api/voice/speak`: one of two words (`paceOf`), never a number; anything
  else is a 400 before any provider call. The server's constants
  (`scripts/voice.mjs` `speechPace`, `SLOW_RATE` 0.8):

  | Provider | Slow setting | Limits (read 2026-11-20) |
  | --- | --- | --- |
  | ElevenLabs | `voice_settings`: the voice's stored settings with `speed: 0.8` | 0.7–1.2, default 1. **Not available on Eleven v3, v4 or v4 Turbo**; Flash and Multilingual v2 take it. Clamped; never sent to a model without it, and never alone (below). |
  | Azure | `<prosody rate="0.8">` around the text (inside `<lang>`) | 0.5–2. **HD voices (DragonHD, DragonHD Omni) don't support `<prosody>`**; never sent to a voice with `:` in its name. |
  | macOS | `say -r 100` | words a minute; no relative rate, and each voice's default differs: measured 0.73–0.83x across six voices. |

  Where the voice can't slow down itself (**Eleven v4, the default model**,
  v3, an Azure HD voice) the clip is made at normal speed and the reply
  carries `X-Lingo-Playback-Rate: 0.8`; the Go tab plays that clip at that
  rate times the learner's playback speed (§How a turn works, "Playback
  speed") with the pitch kept (`preservesPitch`). So a slow mark is always
  heard and never applied twice. A normal piece's provider request is byte
  for byte what it was.
- **ElevenLabs: the speed never goes alone.** A `voice_settings` holding
  only `speed` resets the voice's other stored settings to the API
  defaults, so a slow part would be delivered differently from the rest of
  its line. Measured 2026-11 with real calls (run by the project owner):
  `eleven_multilingual_v2`, a fixed seed, a voice stored at stability 1,
  similarity 1, style 0.99, two sentences, clip sizes in bytes:

  | `voice_settings` sent | Sentence 1 | Sentence 2 |
  | --- | --- | --- |
  | none | 27210 | 32225 |
  | the stored settings + `speed: 1.0` | 27210 | 32225 |
  | `speed: 1.0` only | 26374 | 30972 |
  | the API defaults (0.5, 0.75, 0) + `speed: 1.0` | 26374 | 30972 |

  So a slow piece is sent the voice's stored settings merged with the speed
  (`elevenSpeechRequest`'s `settings`, cleaned by `elevenStoredSettings`).
  They are read with `GET /v1/voices/{voice_id}/settings` (a free read, not
  synthesis) and kept in memory for 10 minutes per ElevenLabs key and voice
  (`storedElevenSettings` in `web/server/voice.ts`; the settings belong to
  the one ElevenLabs account, so users sharing a voice share the read). If
  the read fails or isn't a settings object, nothing partial is sent: the
  clip is made at normal speed and goes the `X-Lingo-Playback-Rate` way; the
  failure is held 30 s so an outage isn't a read per clip.
- **Cache.** `/speak` has no server cache; the Go tab's per-session clip
  map keys a slow piece apart (`@slow`). `synthesize()` takes the pace, and
  a caller that caches puts `speechPace().speed` in its `audioKey` (a
  provider-slowed clip is its own file; a browser-slowed one is the normal
  clip). The character card's sounds and Practice's phrase audio stay at
  speed 1.
- **The transcript** never shows the mark; a slow piece only carries a
  "Spoken slowly" tooltip.
- **Not checked by ear yet**: Arabic, Spanish and Mandarin at 0.8, per
  provider, including whether either kind of slowing (the provider's, or
  the browser's time-stretch) bends Mandarin tones, now also at the
  playback speed's 0.75× (0.6× on a slow piece).


## Hearing a drill's words

One vowel said alone ("un", "eau") is heard as a filler ("Euh") even with
hints, so a First steps drill checks the recording itself (ld-b0cv; rules
`scripts/drill-hearing.mjs`, server `web/server/drillHearing.ts`; no
migration).

- **What was asked for.** Each drill turn ends with an `ASK:` line naming the
  word the learner should say (`ASK_REMINDER`, `parseAsk`). The server keeps
  it in memory, one per conversation. It is never sent to the browser, spoken
  or stored: it can be the answer to a recall question (`stripAsk` also takes
  out one written loosely, in brackets or at the end of a spoken line). It is
  dropped as the next reply starts to play.
- **The check.** When the transcript isn't that word, holds no other word the
  drill taught (read for either transcription provider; unknown, no check),
  isn't two words of the learner's own language, and the word is short enough to be misheard, Azure scores the
  recording against it before the words go back to the page (at most
  `HEARING.waitMs`). A match (no error, nothing extra
  said, `ACCEPT_SCORE` or more) makes the
  transcript that word, everywhere. In a test of 47 synthetic French and
  Italian clips, right words by native voices scored 78 or more, "euh" for a
  French word 0, and other wrong words said alone 50 or less. No real
  learner's voice was measured.
- **Tiny words in a phrase.** The drill frames (`content/frame-drill.md`,
  `content/kids/frame-drill.md`) have a word of one short syllable said alone
  by the narrator, then practised and recalled inside a tiny phrase ("un
  café"), which speech recognition hears far better; `ASK:` is then the
  phrase.
- **How sure anyone can be** (`hearability`, from the spelling): `hard` (one
  tiny word), `fair` (a short word), `clear` (longer, or several words). With
  no match, or no check, the turn's prompt gets a `[HEARING CHECK]` block: a
  hard word is never called wrong, and is tried again inside a tiny phrase; a
  fair one "didn't come through" and gets one more go; a clear one's
  transcript is mostly trusted. Kids are cheered and move on.
  The block is only for the last recording's own words, never a typed answer
  or a number in digits. The live tone or word check scores a drill's
  recording only when its transcript is the word asked for.
- **Where it runs.** Languages the word check measures (`wordCheckLocale`),
  with Azure's keys and the coaching dial not off. Elsewhere (Mandarin, whose
  tones Azure's score wouldn't tell apart; Greek) only the block's guidance
  applies. A restart forgets the word, and the next answer isn't checked.

The dojo master never hears the learner, in any session: `CANT_HEAR_RULE`
keeps it from praising or correcting a sound it only read, unless a
`[PRONUNCIATION CHECK]` says so.

## Saved conversations

Every session is saved for the active learner's current language, turn by turn, and listed in
the Library tab's **History** (docs/DATA.md §Conversations has the tables).

A scene played before builds on its last attempt (docs/DATA.md §Revisit):
for adults, every turn's system prompt ends with a **Building on last time**
section (the earlier recap's summary, corrections and kept phrases, between
`[LAST TIME IN THIS SCENE]` and `[END OF LAST TIME]`), and the Go tab says
which session it builds on. Its warm-up teaches phrases the earlier ones
didn't, and the person, the moment and the reason change (**Going further
this time**, same section of DATA.md). History's **Play again** loads a session's
pack, as played, into the Go tab.

- **Start.** The session's first turn makes a conversation
  (`POST /api/conversations`) with the pack as played, the scene's title,
  the target variant, the model and the session length. Each turn then
  names it (`conversationId`), and once the dojo master has answered, the
  server stores the learner's words and the reply in one transaction, in
  the shapes the transcript uses (lines with segments, gender and timing,
  glosses, choices, stage, cast notes), with the turn's duration and cost.
  If the conversation can't be made, the session goes on unsaved and says
  so; the next turn tries again, and the conversation it makes starts where
  saving stopped, so the turns in between are stored too. The conversation
  keeps the session's languages (the profile under the pack's overrides),
  and History shows its glosses and translations in those, whatever the
  profile says later.
- **What is stored is what the screen shows.** The browser still sends the
  whole history every turn, and the server makes the stored turns match it
  before appending (`scripts/conversations.mjs` `planTurnWrite`; the exact
  rule is in DATA.md §Conversations, "Reconciling"): stored turns that agree
  with the screen stay untouched, and the history may replace only the
  final reply. So a turn that failed or was stopped (its words stay on
  screen with no reply) is stored reply-less by the next turn, and a reply
  the server finished but the browser dropped (Stop just as it landed) is
  deleted by the next turn. A history that doesn't cover what is stored
  (shorter, or different earlier on) rewrites nothing: the turn is only
  appended. A dojo master turn stored from the browser's history rather
  than from the server's own reply is marked `from_client`. "Check what it
  heard" never shows: only the words finally sent reach a turn. A recast
  changes voices, not words; the turn's `CAST` notes are stored as the
  reply had them. Turns are numbered by their place on screen, so `idx`
  stays gap-free and in order. A session is capped at 2000 history entries
  (a 413 past that; Restart starts a new one).
- **End.** **End scene** (always out in the talk dock, on a phone too;
  ld-1rx4) finishes the session: the transcript stays to read and copy, and
  **Pick another scene** (Home's picker) or **Play it again** (a random
  scene's Draw another scene) comes next. In the closing part (a debrief, a
  kids ending: `inClosingPart`) the dock also asks whether you are finished,
  with the same button; the app never ends a scene by itself. Home's scene
  card has **End it and pick another** while one is going: it ends the
  session (`endSeq`) and opens the picker. The rules are `web/src/endScene.ts`:
  with nothing whole said yet (the opening still coming, or Draw another
  swapping) End goes back to Start; the recap is that of the latest
  conversation that stored something the learner said, one leaving Go had
  already closed included; and Play it again reads Start the scene once the
  draft holds another scene. A session deleted meanwhile has no recap. Close shows
  only while no scene is going. Restart, Close,
  leaving the Go tab and a learner or language switch (or logging out) end
  the conversation too. The page going does not (§Reload): a session nobody
  comes back to ends with its two idle hours, below.
  Leaving Go keeps the session on screen: carrying on when you come back
  saves into a new conversation from that turn on (until then the header
  no longer says "saving to History": nothing is). A turn that was still
  getting ready when Go was left (drawing the cast, creating its
  conversation) is stored in a conversation that is never kept open: it
  ends once that turn has its answer (`web/src/conversationLife.ts`). A turn still on its way
  when the conversation ends is stored in it first: the browser sends End
  once that turn has its answer (except at Close and a switch), and
  on the server End waits for a turn it already holds and refuses, before
  anything runs, a turn that arrives while it is ending. A
  conversation nobody ended is ended two hours after its last turn, by the
  next request that touches that learner's conversations (not while a turn
  for it is running), and its end is that last turn. A turn on an ended conversation (another device, two idle
  hours) or a deleted one is refused before anything runs, and the Go tab
  starts a new conversation with that turn and sends it again.
- **History** lists past sessions, newest first, 20 at a time, with the
  date, length (start to end, or to the last turn while open), turns and
  the recap's summary. Opening one shows the transcript read-only, glosses
  tappable as in the session, without audio, with its session recap below.
  Delete removes it and its turns for good, after a confirm.
- **Session recap.** After End, a card under the transcript waits quietly
  while one model call reads the session (in the background; End never
  waits for it), then shows a summary, the phrases kept (☆ Star, a link to
  the bank), what went well and what to work on. How you did on each phrase
  becomes a review in the bank's schedule. If it fails twice the card
  offers Retry recap. docs/DATA.md §Post-session extraction has the rest.

### Reload

A reload, planned or not, goes on with the session (ld-ch4).

- **Kept in the browser** (`web/src/liveSession.ts`, `localStorage`, one per
  language profile): the transcript as it is on screen, the plan, the clock,
  the cast and who holds which voice, the conversation's id, the tone and
  word marks (not the recordings), what is typed in the box, and the recap
  card's conversation after End. Written as each thing lands; a reply still
  streaming isn't part of it, as nothing of it is stored yet. Restart, Play
  it again, Close, a learner or language switch and logging out drop it.
  Logging out drops every language's. Opening the learner list doesn't:
  the session goes on if the same learner comes back, and ends when another
  is picked there (`endLeftSession`).
- **Picked up** at the next load: the Go tab opens on the session, says
  "Picked up where you left off" and waits. It never starts to listen or
  play on its own. A session last spoken in two hours ago or more
  (`LIVE_MAX_AGE_MS`, the server's own idle end) is ended instead.
- **Then the server's copy.** The stored turns are read back, and a reply
  stored after the page went is added (`withStored`): only where everything
  the screen has agrees with what is stored, else the screen stays as it is.
  A conversation that ended meanwhile is let go, and the next turn starts
  another.
- **Ask again** shows under a learner's line with no reply (the page or the
  network went while it was on its way, it failed, or Stop). It reads the
  stored turns first, so a reply that did land is played, not asked for twice.
- **One tab.** A Web Lock per language keeps two tabs from writing one
  session; another tab says the session is open elsewhere. A browser without
  Web Locks keeps it without that guard.
- **Reloads the app made itself** (`web/src/keepPage.ts`). Vite's client
  reloads the page when its websocket drops, which a phone does at each lock
  or app switch. While a session, a practice round or a picture game is
  going, the reload is held until it is over. With nothing going, a page on
  any host but localhost reloads after a dropped socket only when the server
  was restarted (`boot` in `GET /api/auth/me`, new at each start).
- **Not kept:** a picture game in progress (held from the app's own reloads
  only), and a recording not yet sent. iOS may ask for the microphone again
  on a new page load; that is the browser's.
- Tests: `scripts/tests/live-session.test.mjs`.

## Settings

Saved **per user**, in the database (`user_settings.voice`, docs/DATA.md;
before logins this was `data/voice.json`, which now only seeds the first
admin): two people sharing the app keep their own voices. Every voice route
needs a login, and a turn or cast runs in the active learner's mode (a body
`mode` that disagrees is a 400). One turn at a time per conversation (a turn
that isn't being saved: per login session), so two people, or two devices,
practising never block each other, and one session can't race itself (a
second turn while one runs is a 409). The settings are: voice provider, speech-to-text
provider, ElevenLabs model (Eleven v4 by default; Flash v2.5 is fastest and
cheapest), Claude model for the dojo master, turn-taking, the last session
length per mode (`sessionMinutes`, set from the Go tab's picker), and a voice per
**slot per locale**. A slot is a speaker and a gender (Narrator · woman,
Character · man, …). Each slot is **🎲 Random** (the default) or a voice you
chose. Voices are kept per locale, so a Mandarin voice choice survives a switch to a
Spanish pack and back. Languages map to locales in `scripts/voice.mjs`
`localeFor`; a test fails if a language in `content/languages.yaml` has no
locale.

## The cast: new voices every session

At Start, `POST /api/voice/cast` draws the session's voices
(`scripts/voice.mjs` `pickCast`). A slot you set keeps its voice. A Random
slot draws a native speaker of its gender, distinct from the others where it
can: for ElevenLabs, from the 40 most-used Voice Library voices for the locale
(a paid plan can use library voices by id, so nothing is added to the
account), and for Azure and macOS, from their own voices for the locale:
native voices of that gender, then native voices with no gender label, and
only then other locales' voices; macOS sound-effect voices (Albert,
Bubbles, …) are labelled "novelty" and never drawn. If ElevenLabs refuses a
drawn library voice (400, 402, 403, 404 or 422: statuses that mean this
voice can't be used, not a bad key, spent credits, a rate limit or a
transient error), the line is retried in that person's
fallback, else in your voice for that exact slot, else in a voice borrowed from another slot
(`speechVoices`). For ElevenLabs `/cast` names a distinct account voice of
the slot's gender as each slot's fallback, premade voices first, since any
plan can speak with those (`castFallbacks`). Once a retry works the library
voice counts as refused: later lines go straight to the retry voice, and
later casts skip it, for the rest of the server's run.

**One language's voices only.** A voice native to a third language reads the
target words in its own (a German voice says 一 as "Ich"), so a draw never
leaves the session's two languages. The library search is for the target
language, narrowed to the locale in the library's own spelling
(`elevenLibraryLocale`: Mandarin is `cmn-TW` / `cmn-CN` there, not `zh-TW` /
`zh-CN`, and a locale it doesn't know is a 400). With fewer than four voices
for the exact locale, or a locale the library refuses, the search widens to
every voice of the language (another Mandarin for Taiwanese Mandarin); the
exact-locale voices are still drawn first (`exact`, in `pickCast`), so the
others only fill the parts left over. A locale the library doesn't list
(de-CH) is searched by language from the start. Cantonese (`zh-HK`) is not
searched at all: the library files it under `zh`, which returns Mandarin. A
timeout, rate limit or bad key is not retried wider, and every failed search
is logged (`[voice] library search …`).

With no library voice, the account's voices native to the target are used,
then those native to the learner's own language (from the learner on the
session; `nativeLocale` in the `/cast` body only when the learner has none),
then ElevenLabs' premade voices, which any plan can speak with: an accent
beats silence, and that is the one case a voice of another language speaks.
The fallbacks follow the same rule. Gender gives way before language: an
account whose only English voices are women's has a woman read a man's
part rather than hand it to a German man.

**Ages.** The dojo master writes a `CAST:` line (shown, never spoken;
`parseCast`) whenever someone speaks for the first time or a different
person takes over a voice tag: `CAST: CHARACTER-F old, Doña Carmen, the
fruit vendor`. The age is one of child, young, middle-aged or old right
after the tag, followed by a comma (or other punctuation, or the line's end) (also read: "elderly", "middle age", "aged 70", "7-year-old";
under 13 a child, under 30 young, under 60 middle-aged). Only that place is
read: a free description ("an elderly woman", "the old man's daughter")
was misread too often, so a line without the word there is ignored and the
slot keeps its voice. Who they are is what follows, after a comma, dash or
semicolon. The turn reply carries these as `castNotes`, and they go back
in the replay.

**People and names (ld-fb94).** A tag says a role and a gender, and two
women can share a scene, so everyone but the narrator has their name on the
tag: `CHARACTER-F Doña Carmen: …`, the scenario's name for them or one the
dojo master gives them. It is the line's `name` (stored with the turn, no
migration), the label in the transcript, History and Copy transcript (the
role shows on hover), and who the voice belongs to. The rules are pure, in
`web/shared/voice-cast.ts`: a shorter form of one known name, or the same
with a title, is that person ("Carmen"; accents don't count), on a tag and
in a CAST line alike, while a longer name is someone else ("María José"
after "María"). A tag with no name, or with only an age or a way of
speaking ("(whispering)"), is whoever had it last (`resolvePerson`; the turn
route passes the whole session's people to the parser),
and lines stored before names take theirs from their CAST lines
(`peopleIn`). Someone only described keeps the description ("Customs
agent"). The narrator and the kids' sidekick are one person each.

Each character also has a face of their own: the scene's people are numbered
as they first speak (`whoIsWho`) and take the critters of `Mascots.tsx` in
that order, eight before one repeats, the same after a reload and in History.

In a scene where asking for names is the point (a scenario's `names: ask`;
the party), the adapter has the dojo master put a `?` after the name of
anyone the learner hasn't been told ("CHARACTER-F Rosa?:"). It is the line's
`unmet`, and the label, the header and Copy transcript say **Guest** (the
next one **Guest 2**) until a line of theirs comes without it or the name is
said aloud after they came in (`guestsIn`; not as a sentence's first word,
and in full while two share it); then all their lines show the name. A tag
with no name keeps what it was, and someone new from a CAST line isn't told.
The header lists only people who have had a line. In any
other scene the rule isn't in the prompt and a `?` is dropped.

Each person has a voice of their own for the whole session (`recast` in
`VoicePanel.tsx`, `sceneCast`, `tagVoiceFits`). The voice drawn for a tag at
Start goes to the first person on it whose age it fits; anyone else is drawn
another before their line plays (`/cast` with `slots`, `ages` when known,
and `avoid`: every voice and fallback in use or kept for a tag). Only the
people of the current reply (or of a line played again) are drawn for, and someone from a reply that was
stopped or failed gives their voice back. This holds on every provider;
where no other voice of the gender is left, two people share one. A voice
you set for a tag is its first person's, and the next person on that tag
gets a Random one; a refused one falls back to their own account voice
before yours. A recast is, for ElevenLabs, a library search filtered by age
(young, middle aged, old; a child takes the youngest), else the locale's
library voices of that gender nearest the age, else the provider's own
voices nearest it (`castPools`, `poolFor`). If the library can't be reached,
the person speaks in the tag's voice (never an English account voice), and
the next turn tries again, twice at most. Voice lists carry ages where the
provider labels them (ElevenLabs; macOS Grandma and Grandpa). Restart draws
again, and the header lists who is speaking with which voice.

The narrator's gender is drawn too, unless the pack's narrator unit fixes it
(`narrator-female`, `narrator-kids-male`, …). The default
`narrator-native-rotating` asks the model to "pick at random", but a model
picks the same gender every time, so the app makes the draw and states it in
the system prompt (`narratorDirective`).

## Practice drills: phrase audio and speak-it

The Practice tab's listening and speak-it drills (docs/DATA.md §As built
(phase 7b)) use the same providers and keys, server-side only:

- **Phrase audio.** `GET /api/practice/audio/:phraseId` says one of the
  active language's phrases with your TTS provider in your voice for that
  language (the narrator's slot first; with none picked, the default voice:
  see §Default voice). The synthesis is
  `/api/voice/speak`'s (`synthesize()` in `web/server/voice.ts`), with no
  cast and no retry in another voice. The audio is cached on disk
  (`scripts/audio-cache.mjs`): `data/audio/<sha256>.mp3` (`.wav` for macOS
  voices), keyed on the user, provider, voice, model, output format,
  locale, speed and text, so a replay and the next session never pay
  again; changing any of them is a new file. `LINGO_AUDIO_DIR` moves it (else `<LINGO_DATA_DIR or data/>/audio`)
  and `LINGO_AUDIO_CACHE_MB` bounds it (default 256 MB, least recently used
  first). Writes are atomic; the route takes a phrase id, never a hash or
  text, and files are per user, so the cache can't be used to hear or
  time another account's phrases. Hit or miss is logged, never sent. A
  macOS voice setup with no voice installed for the locale is a 400, not
  the Mac's own-language voice. Paid calls from these routes (an audio
  miss, a transcription) share the user's two paid slots with the Go tab
  (§Paid calls at once; 429 beyond). The kids word game's
  `GET /api/game/audio/:phraseId` (docs/DATA.md §Kids word game) is the
  same clip through the same cache and slots, for a kids learner.
- **Speak-it.** `POST /api/practice/transcribe` takes the recording (the
  same 16 kHz WAV as a turn) and answers `{text}` with your STT provider
  in the language's locale. Unlike a turn it sends **no keyterms**: the
  expected answer would be heard into the transcript. Only a WAV
  (`audio/wav`, `audio/wave`, `audio/x-wav`; else 415), at most 8 MiB. It
  records nothing; the answer is sent after you see what was heard. The
  card lets go of the microphone, and cancels the transcription, when it
  goes, even while the microphone is still opening.

## Default voice

Every slot may stay Random: a session's cast draws voices for them. A line
said outside a session has no cast, so when no voice is saved for the
locale (`voiceFor` finds nothing, borrowing included) the server picks one
(`defaultVoice` in `scripts/voice.mjs`, used by `/api/voice/speak`, the
phrase audio and `/api/voice/sound`):

- **Every provider: a native speaker first.** A word in a voice of another
  language is said wrong (a German "rot" in an English voice), so a voice
  whose primary language is the locale's comes before any other; the voice
  is the best of its tier (`bestFirst`): the locale's own region (a voice
  verified or accented for that region, `region` 2: cmn-CN for zh-CN,
  cmn-TW for zh-TW; then an unspecified or standard accent, 1; another
  region's, 0), then a plain name (never "[Suspense] ...", ads, ASMR,
  characters while another exists), then a use case fit for words
  (explainer, conversational, narration), then premade; ties keep the
  list's order (rank, name, id). A locale keeps one voice and its cached
  clips stay valid. A voice whose own `labels.language` is not the
  locale's never outranks one that is, however many languages it lists.
- **ElevenLabs:** a native voice of your account (of the narrator's gender
  when the line names one; a native one before another gender, as
  pronunciation comes first), and only with no
  native voice at all a premade one (any plan can speak with them). A
  native voice added from the library may be refused on a plan without
  library access (400, 402, 403, 404 or 422, the statuses `retryInOtherVoice`
  names; they surface as "ElevenLabs answered 402: ..."): `outsideClip`
  (the picture game's and Practice's words, the character card's sounds, the
  compare clips) then makes the clip in the account's first premade voice
  of the gender (`defaultVoicePlan`'s `fallback`) and stores it under that
  voice's key; `/api/voice/speak` does the same for a line with no cast. The
  refusal is not remembered (a plan that gains access is heard on the
  next clip) and the log line names the voices and the status, never the
  text. A voice the learner saved is never swapped. Any other failure is
  the usual 502.
- **Azure:** the locale's first voice of that gender, else its first voice
  (a voice that only lists the locale as a secondary one, only when there
  is no other).
- **macOS:** the locale's first installed voice. With none installed, the
  Go tab still speaks with the Mac's own voice, as before; a phrase or a
  sound is a 400 (that audio would be cached).

No native voice on the account (ElevenLabs), or only a secondary-locale one
(Azure), is a warning, not a block: the words still play, in the first
other voice, and the picture game's status (`audioNote`) and Practice's
(`setup.audioNote`) say "no native <locale> voice on this account ... add
one in the Go tab's voice settings". macOS with no installed voice for the
locale stays the refusal it was (`audio`). The warning reads the cached
voice list (a free call); nothing paid runs for a status.

Since the order changed, a locale's clips are made again in the native
voice on first play (the cache key includes the voice); old clips of the
previous default are left on disk, unused. In a Go-tab session the cast
draws Random slots from native library voices; `castFallbacks` (premade
first, any language) is used only after a library voice is refused, and a
line with no cast and nothing saved takes this default.

The provider's voice list is read once per server process (an hour at most
for the paid ones, keyed by provider and a hash of its key; a failed read
is kept for 30 seconds), never once per line. The default only stands in for "no voice saved": a provider
without its keys is still the 400 that says which keys to add. The Practice
tab's setup check (`voiceReady`) asks no provider: it reports a missing key
or a missing macOS voice, never "no voice picked".

## Character sounds

The character card (`web/src/components/CharCard.tsx`) plays sounds through
`POST /api/voice/sound {text, locale}` (`handleVoiceSound` in
`web/server/voice.ts`, mounted with `learner: true`): Hear it, a speaker
button per reading, each pinyin initial and final, each zhuyin symbol and
tone mark, and the sound chart (`SoundChart.tsx`: the 37 zhuyin symbols as
initials, medials and finals, and the five tones). The route only takes 1
to 4 Han characters (400 otherwise, before any provider call; zhuyin and
tone marks are heard through exemplar characters, never sent), so it can't serve as a general text-to-speech cache on
the owner's credits. It speaks in the narrator's voice for the locale as
above, through the phrase audio's disk cache (`audioKey`/`cachedAudio`,
keyed per user; `paidSlot`; `Cache-Control: private, no-store`): the same
text, voice and locale is synthesized once. The page also keeps each
sound's audio for its own life (`useSound.ts`).

A voice given a lone character says its usual reading, so every sound is an
exemplar character (`web/src/script/sounds.ts`, checked against pinyin-pro
in `scripts/tests/sounds.test.mjs`):

- **A reading:** the first is the character itself. Another reading of a
  character with several is said by a common character read *only* that
  way (行 háng: "as in 杭"), found by `zh.ts` `exemplars()`: pinyin-pro has
  no reading → character lookup, so the first time a card needs one it
  reads every common character of the learner's script (Big5's 5,401
  for zh-TW, GB 2312's 3,755 otherwise, both from the browser's own
  `TextDecoder`) and indexes the ones with a single reading. A reading
  with no such character has its button disabled, saying why.
- **A zhuyin symbol** (and the pinyin initial or one-symbol final that
  matches it): a fixed table of the classroom names (ㄅ 玻, ㄆ 坡 …), with
  the ones whose character had another reading replaced (ㄉ 德, ㄌ 叻, ㄏ 河,
  ㄙ 絲, ㄛ 噢). ㄝ, ㄟ and ㄥ have no character of their own: they are heard
  in 耶, 黑 and 燈. ㄈ keeps 佛 (no character is read only fo; its usual
  reading is fó). A final of several symbols (ㄧㄤ) is its syllable with no
  initial, from the same index. The i of zhi chi shi ri zi ci si plays
  nothing: the initial is the whole syllable.
- **Tones:** 媽 麻 馬 罵, and the neutral tone as the second syllable of
  媽媽 (嗎 alone may be said má).

A mainland learner sees and hears the simplified forms (`inScript`).

## Pronunciation

Speech-to-text is generous: a wrong tone still transcribes as the right
word, so the dojo master never hears about it. `scripts/pronunciation.mjs`
scores a recording against the text it was meant to be. Stage 0 (bead
ld-ne0.1) is the engine described here; stage 1 (ld-ne0.2) calls it where
the text is known, Practice's speak-it and the character card (§Pronunciation
in the app, below). Nothing is stored. v1 scores Mandarin tones (zh-CN and
zh-TW; `scoresTones(locale)`).

One result whichever engine ran:

```
{ provider: "azure" | "local",
  syllables: [{ char, pinyin, baseTone, expectedTone, accept, heardTone,
                verdict: "ok" | "off" | "unsure", confidence, reason?,
                margin?, score?, startMs, endMs, pitch }],
  overall? }
```

`verdict` is `off` only when the engine is confident; whatever it can't
vouch for is `unsure`, with a `reason` (`short`, `unvoiced`, `creaky`,
`neutral`, `untimed`, `octave`, `apart`, `soft`, `clipped`, `timings`,
`edges`, `lopsided`, `trimmed`, `scattered`, `background`, `track`,
`unclear`, `omitted`). A syllable read through creak also carries
`creaky: true`; a creaky `ok` is half a measurement and is left out of
`overall`. A false alarm costs more than a
miss. `margin` is how far the contour is from the nearest right answer, in
semitones (0 or more: every accepted tone is ruled out). `pitch` is the syllable's curve for drawing: 16 points in semitones
above or below the speaker's median, `null` where unvoiced;
`referenceCurves()` makes the same from the narrator's clip.

**Which engine** is a pure function of the keys, `pronunciationProvider(keys)`
over `voiceKeys()`: Azure when `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION`
are both set, else local. No other paid service.

**What should have been said.** `expectedSyllables(text, readings)` takes
each character's dictionary reading (`readCodePoints` in
`web/src/script/zh.ts`: pinyin-pro with the Taiwan readings and particle
fixes, so 星期 expects qí for zh-TW and qī for zh-CN) and applies the
connected-speech rules before anything is compared:

- third-tone sandhi: the third tone before the last of a run rises (你好
  ní hǎo); further back both readings are accepted (我很好), since the
  grouping needs word boundaries;
- 不 is bú before a fourth tone; 一 is yí before a fourth tone and yì before
  the others, yī at the end and in numbers (第一, 十一, 一九九八), with both
  accepted where only a word list could tell (一月, and any 一 after another
  syllable, which may be the end of a word: 统一了, 唯一的); A不A and 看一看
  accept the neutral reading too;
- a third tone doubled into a neutral one (姐姐, 奶奶, 宝宝) may rise
  (jiéjie) or stay low: both are accepted;
- the half third: a third tone before another tone is low without the rise,
  and counts as a third tone;
- the neutral tone is not judged.

Each syllable carries `accept`, every tone that counts as right, which is
deliberately wider than `expectedTone` wherever the rule is uncertain. Not
handled: sandhi that depends on word grouping beyond the above, 儿 endings,
and Taiwan's fuller (less neutral) second syllables, where a zh-TW learner
saying a full tone on a syllable the reader marks neutral is simply not
judged.

**The local scorer** (`scoreTones`) is pure JS on the 16 kHz mono WAV the
browser already sends, with no dependency:

1. `trackPitch`: YIN (de Cheveigné & Kawahara 2002) every 10 ms over
   60–800 Hz, written out in the module (sixty lines, nothing native).
   Octave slips are undone per voiced run (a short piece an octave from
   the rest of its run), never across a silence. Each frame also carries
   its zero-crossing rate, which tells creak from the hiss of s or sh.
   The track carries its pitch twice: `f0`, finished on the whole
   recording (silence floor, octave repairs, range gate), for drawing;
   and `rawF0`, from before those steps, which is what `scoreTones`
   reads. It is a plain field, so a track survives a structured copy (a
   worker's `postMessage`, a cache that keeps typed arrays). It does not
   survive JSON, which turns a typed array into an object with no
   length: such a track is not used at all. A track without a usable
   `rawF0` is tracked again from the samples, and with no samples
   nothing is judged (`track`). The recording's length (the 30-second
   limit, "inside the recording") is taken from the samples when they
   are passed, else from a usable track; never from a copy's arrays.
2. Where the speech is. A push-to-talk recording has a second of room
   before and after the words, with key presses, knocks, coughs, another
   voice, a hum. There are two ways of knowing where the syllables are,
   and they are not equals.

   **With `timings`** (one `{ startMs, endMs }` per syllable from a
   recogniser whose extents can be trusted: Azure's per-syllable
   `Phonemes`, through `mergeAzure`). This is the way to score a real
   microphone. Pitch is measured inside each span and nowhere else: the
   silence floor, the octave repairs, the range gate and the recording's
   own range are all redone on the spans' frames alone (from `rawF0`),
   so nothing outside the spans it is given can change a verdict.

   That is true by construction and only as good as the spans. **It
   assumes the recogniser draws the same spans on a noisy recording as
   on a clean one, and that has not been measured**: the proof's noise
   rows on timings reuse Azure's spans for the clean clips. So the spans
   are doubted too (`TIMING_RULES`):
   - Checked first (`timingsProblem`): one per syllable, in order, each
     40 to 1500 ms (one syllable said on its own: up to 3000 ms, since
     Azure runs the last span on over the silence after it and there is
     no neighbour to swallow), inside the recording. If not, every syllable is
     `unsure`, reason `timings`, and the result's `timingsProblem` says
     why: never a guess from energy.
   - `edges`: the recording is read again with all spans 40 ms earlier
     and later and with each boundary between neighbours 40 ms either
     way (`jitteredTimings`, at most 2n more readings), and a verdict
     stands only where every reading gives it for the same tone. (A
     reading where the moved span merely takes in a separate sound,
     `apart`, is not held against it.) A span that a move would leave
     under 40 ms (a short one at the end of the recording) stays put in
     that reading while the others move; a syllable whose own span moved
     in no reading at all is `edges` too, since no readings agreeing is
     not agreement. The result's `readings` says how many were made.
   - `lopsided`: of two neighbouring spans, one with hardly any voice in
     it, or one under 100 ms beside one three times its length. One span
     has the other's sound; neither is judged.
   - A word Azure times as a whole is cut by energy inside that word's
     span only, and those cuts are marked `rough`: they count for what a
     fallback cut does (`FALLBACK_TRUST`).
   What the guards cost and what wrong spans still get through is the
   proof's "When the spans are wrong" (and in small in `npm test`).
   **The jitter, sliver and lopsided values were chosen on the same
   clips and the same span errors that table measures: it is in-sample.**
   What it supports: spans 50 ms off, or with one boundary 50 ms off,
   are mostly withheld (2 to 6 wrong tones still pass as ok in some 750
   to 1500 phrase syllables). A span that swallowed its neighbour is
   withheld when the neighbour is left a sliver (60 ms: 0 and 1 wrong
   ok), which is the case the sliver bar was set for; leave the
   neighbour 110, 130 or 160 ms and 14, 9 and 8 wrong tones pass as ok,
   with one false alarm. Spans 100 ms off and more pass some wrong tones
   as ok as well. On generated syllables run together (20 ms apart,
   `npm test`) the off-design rows and the 100 ms rows also produce
   false alarms.

   Scribe's character times are where the
   recogniser emitted a character, not a syllable's extent: they are
   `anchors` for the energy cuts at most, never `timings`.

   **Without** (the fallback). The speech has to be found by energy
   (`TRIM_RULES`: voiced runs of 80 ms or more within 12 dB of the loudest
   voiced frame are speech by any measure; 250 ms is kept before the
   first and 120 ms after the last). Five rounds of review each found a
   sound that the bars took for speech or speech they took for noise, so
   the bars are not believed. The rule: any doubt about where the speech
   is ends in `unsure`, for an `ok` as much as for an `off`.
   - A run that may or may not be speech (anything else within 200 ms of
     the sure runs; in a phrase, any run within 26 dB wherever it is) is
     read both ways, in every combination with the other doubted runs (up
     to three: eight readings), and a verdict stands only where all
     readings give the same verdict and the same tone. The rest is
     `trimmed`.
   - Sounds long enough to be a syllable that lie more than 200 ms
     apart leave the whole recording unjudged, `scattered`: one may be a
     cough, another voice, a chair, or the speaker paused, and reading
     them all as speech puts the cuts on the wrong characters. "Long
     enough" is 60 ms of sound, which is a voiced run of 90 ms in the
     track (a frame's analysis window reaches some 15 ms past each end of
     a sound): a 40 ms knock is a 70 ms run and is not one. It is
     doubted instead, like any other stray run.
   - More than three doubted runs: not read at all (`trimmed`).
   - A loud run is joined to the one before it across a hole of up to
     `joinMs` only where the pitch carries on (within 7 semitones of
     where the run before stopped, `stepAcross`: the closest of each
     side's two pitches nearest the hole, so a frame the tracker slipped
     beside the hole doesn't split a syllable, and the end of a steep
     fall isn't averaged back up it): a knock 50 ms after the last
     syllable is its own run, doubted like any other, not more of that
     syllable (ld-ne0.7).
   Every number in `TRIM_RULES` was chosen on 43 real clips from ONE
   speaker (as was the half weight of a creaky `ok`); none is held out.
   `trimToSpeech` is the bars' opinion alone, for drawing and the proof.

   **Either way**, a pitched background (a voiced stretch of 300 ms or
   more, softer than the speech, holding its pitch within half a
   semitone: mains hum, a fan) leaves everything unjudged, `background`:
   it is under the syllables too. It is the one thing outside the timed
   spans that is looked at, and it can only withhold verdicts.

   What this costs and what it still lets through is measured, per
   syllable against the clean clip: the proof's "With lead-in noise"
   (`scripts/pronunciation-synth.mjs` makes the disturbances), and in
   small in `npm test`. On timings nothing outside the given spans moves
   a verdict (with the assumption above). By energy, a stray sound costs
   most of a phrase's verdicts and makes none: under noise the fallback
   is safe, not useful, and its caution costs right answers on clean
   clips as well (the rework took right syllables marked `ok` from 89.1%
   to 85.9% for single syllables and from 70.8% to 66.1% in phrases).

   A recording that is loud in its first 20 ms started inside a
   syllable: the syllable whose span begins there (it starts under 20 ms
   in, `clippedMs`) is not judged (`clipped`), on either path. A route should ask for such a recording
   again. (The proof scores its synthesized clips, which begin with
   their first sound, behind 200 ms of silence for this reason.)

   **Not made safe on either path**, because the disturbance is inside
   the syllable: a pitched knock on top of the first sound (at the
   speaker's own pitch it is the onset, as far as the pitch track can
   tell), and a room that echoes, even a small one (reflections decaying
   over 50 ms already pass wrong tones as ok: reverberation keeps the
   pitch of a moment ago under the next, and the moving part of a
   contour reads flatter). These are stated bounds, with their counts in
   the proof's "With lead-in noise". Real rooms confirm the echo bound
   (ld-ne0.10, the proof's "Real rooms"): a real speaker's clips played
   into 102 measured rooms pass new wrong tones as ok on both paths (on
   Azure's timings from none to a few percent; a small sample), though
   mostly the echo turns verdicts unsure; a whole-recording check (`quickestFallMs`, how fast the
   recording can fall silent) tells echoing rooms from quiet ones but
   costs right verdicts about as fast as it removes wrong ones, so it is
   not in the scorer. It is measured again on clips recorded in rooms
   that really echo (the recordings report's "Echo check by room").

   Azure's spans on noisy audio were measured once (36 synthesized
   clips, the proof's "Azure on the noisy audio"): its first span starts
   50 to 200 ms early when there is noise or a sound before the speech,
   its last ends up to 220 ms late (300 to 500 ms in a room with echo),
   and the boundaries between syllables barely move. Scored on those
   spans, the guards turned almost all of it into lost verdicts: no false
   alarm, and one wrong tone passed as ok, in the echo condition. The
   scorer does not handle echo: it cannot tell reverberation from speech,
   so a recording made in an echoing room may get a wrong tone passed as
   ok. That is a known open gap (bead ld-ne0.10), not claimed safe.
3. Cuts: the `timings`, or else `segmentSyllables`, which cuts the speech
   at its quietest, least voiced frames given the syllable count, kept on
   Scribe's character times when those are passed as `anchors` (below);
   no piece may be longer than three even shares, which bounds the search.
   Its cuts scale the reported confidence (`FALLBACK_TRUST`), and a flag
   on any syllable of a phrase needs a little more margin
   (`phraseMarginSt`), whoever made the cuts; neither is mixed into
   `quality`, which is only how clean the pitch measurement was. A span
   that holds two sounds with 50 ms or more of silence between them is
   not one syllable (`apart`: the span is wrong, or a knock is in it;
   the silence is counted from the edges of any loud sound in the span,
   not only between voiced frames, so a cough close behind the voice
   counts), nor is one whose voice resumes 6 semitones or more from
   where it stopped (`leaps`, the step `stepAcross`'s) across a single
   lost frame or a hole with some quiet in it: a knock 50 ms after a
   falling fourth tone would otherwise be its rise. A hole that stays
   loud is not counted: that is creak, the voice going on without a clear
   period, and a fourth tone can fall 7 semitones or more through a few
   such frames. And a
   syllable whose loudest frame is 20 dB under the loudest
   syllable's is too soft to judge (`soft`).
4. `classifyContour`: five points of each syllable's voiced part against
   tone templates on Chao's five-level scale, scaled to the speaker's own
   range (`speakerRange`: pass one learnt from earlier turns as `speaker`;
   without it only the shape counts, each template stretched to the
   contour, plus the recording's own range from four syllables up). So a
   child's voice, a low adult voice and a narrow one are read the same way.
5. The verdict. `ok` when an accepted tone is the best match or holds a
   third of the belief. `off` only when the contour *rules out* every
   accepted tone, the measurement is clean, and the syllable is long
   enough. `ruleMargins` says by how many semitones each tone is ruled
   out, from features of the shape (the span, the dip before the lowest
   point, the rise from it to the end, the fall from the highest point to
   the end) and, in a voice whose range is known, of the height (where it
   starts, how high or low it sits):
   - tone 1 by three semitones of movement, or by sitting low (only in
     the first two syllables of a phrase: sentences drift down, and "low"
     is read against the whole voice);
   - tone 2 by not coming up at the end while falling or level, or by a
     deep dip that barely comes back;
   - tone 4 by not coming down at the end while level or rising, or by
     ending on a rise;
   - tone 3 by a high level pitch, by a fall that starts high in the range
     (so a fourth tone said for a third is caught), or by a plain rise
     with no dip that starts at mid-range or above. All three need the
     range, and the last is silent when the start of the syllable is
     hidden (creak or a burst before the first voiced frame): a third tone
     that starts at the floor has no fall to show.

   With a known range the semitone bars scale with it (`scaleRange`; the
   range counts between 7 and 12 semitones, so a very wide voice, a small
   child's, is still held to a 12-semitone voice's bars).

   Still never flagged: a low fall said for a fourth tone, and second
   against third when the second dips or the third comes back up. A level
   pitch in the middle of a known range rules nothing out (a syllable
   squeezed flat by its neighbours). Creak in the vowel can confirm
   but never flag: it supports an expected third tone, any other tone is
   `ok` when its voiced part fits and nothing rules it out (at half
   confidence: a low voice creaks wherever a tone touches the bottom of
   its range, the end of a fourth tone as much as a third), and otherwise
   the syllable is `unsure` (`creakFlags` lets creaky syllables be
   flagged; off). A pitch track that jumps seven semitones or more
   between neighbouring frames is cut there; a piece of three frames or
   fewer is a glitch (at the edge of a voiced run, in the middle of a
   vowel, or the neighbouring syllable's pitch where two meet without a
   gap) and is dropped. A jump that remains between the pieces that stay
   is an octave slip the tracker didn't mend (it mends 80 ms or less), and
   so is a contour with no piece longer than a glitch, or a third of it
   and more in glitches, or a glitch taken out of the middle of a vowel
   that is creaky as well: `unsure`, reason `octave`, whatever the label,
   and checked before the creaky-third rule (a slipped stretch reads low,
   which is what that rule looks for).
   The thresholds are `TONE_RULES`; `offMarginSt` is the one knob that
   trades catches for false alarms.

How well that does on synthesized speech, and what it has not been tested
on, is in [pronunciation-proof.md](pronunciation-proof.md), written by
`node scripts/pronunciation-proof.mjs` (not part of `npm test`; `--fetch`,
`--scribe` and `--azure` are the only steps that call a provider and must
be asked for). The thresholds were chosen on two voices and measured on the
other two; the report leads with those held-out numbers and labels
everything else in-sample, and has the trade-off at several margins and the
classifier's raw accuracy before any gate.

**Before wiring it to a route:**

- Start with single syllables and drills. Phrase flags rest on a
  half-semitone margin (`phraseMarginSt`) that the proof clips chose.
- Pass `speaker` only as a range built from the learner's *other*
  recordings (`speakerRange` over earlier turns), never one that includes
  the recording being scored.
- Pass `timings` (Azure's, through `mergeAzure`). Without them the
  scorer has to find the speech by energy, and in a room with any stray
  sound it will mostly say `unsure`. `timings` that are not a list are a
  timings problem (`timings`), never a quiet fall back to energy.
- Before trusting the timings path in a real room, check the
  recogniser's spans there: the same speech clean and with a knock, a
  cough, another voice, and compare the spans that come back. The proof
  does not measure this.
- `scoreTones` is synchronous and refuses more than 30 seconds
  (`LOCAL_MAX_SECONDS`) or 60 syllables (`LOCAL_MAX_SYLLABLES`). That
  much takes about a third of a second, most of it the pitch track (the
  proof's "Speed"); the energy path reads the recording up to eight
  times, the timings path once and then up to 2n times with the spans
  moved (under 100 ms in all for 60 syllables). Run it off the request
  thread (a worker, or the paid-slot queue); a track made on one thread
  can be scored on another, since `rawF0` travels with it.
- Treat `unsure` as silence.

**Real recordings are the next step**, and there is a tool for making
them: `npm run pron:record` (`scripts/pronunciation-record.mjs`, pure half
`scripts/pronunciation-recordings.mjs`, page `scripts/pronunciation-record.html`)
serves one self-contained page on `http://127.0.0.1:38410`. It is not part
of the app: no app route, no database, no login; loopback only, requests
for any other Host refused, POSTs taken only from its own Origin, and a
Content-Security-Policy that lets the page load and send nothing
elsewhere. It walks a speaker (a nickname, adult or child) through the
proof's 31 syllables and phrases said as shown, then 12 syllables said in
another tone on purpose, each with the proof's cached clip as the model
(a prompt with no cached clip is left out; no new paid calls). The page
records with MediaRecorder and writes 16 kHz mono PCM WAV in the browser,
as the app does, with three differences: the browser's echo cancellation,
noise suppression and automatic gain are asked off (raw audio can be
degraded later, processed audio can't be undone; each clip's label says
what the microphone track reports it applied, `getSettings()`, not what
was asked: `raw` only when all three are reported off, so a browser that
doesn't report them all, as Safari probably doesn't (not tested), labels
every clip `processed` even when it did record raw); the recording is decoded
straight at 16 kHz, so the browser's decoder does the resampling (band-limited,
though loosely in Chromium: see §The recorder, whose JS filter the app's
recorder now uses instead); and it keeps recording 250 ms past Stop, for the end of a third
tone's rise. Clips go to
`data/pronunciation-proof/recordings/` (gitignored; the tool refuses to
start, and the proof to write its report, where git would track them or
already tracks a file) under generated names, with one line each in
`labels.tsv`: file, text, what they were asked to say when not the text,
speaker, group, the speaker's own "not sure I said it right", and
`processing` (`raw` or `processed`; a line without it, as in the first
recordings, is read as `processed`). A clip is kept only once its line
reads back from the file. The page names a prompt by its text and what was
asked, so a tab left open across a restart is told to reload rather than
filing a clip under another text. A name is one person whatever its
capitals, in the group first given; a typed name that already exists is
asked about ("Carry on as …"), never merged silently. What a key does
is one pure function (`keyAction`, whose source the recorder puts into
the page, so `npm test` runs the page's own code): space records and
stops even over a focused button, only the checkbox keeps it, and the
model clip never plays while the microphone is recording.
What is done is derived from that file, so a session resumes. After each
kept clip the page prints the local scorer's verdict as a test readout,
not a grade. `npm run pron:proof` (`pronunciation-proof.mjs --recordings`)
scores them per speaker: catches on the deliberately wrong clips, false
alarms on the rest, the "not sure" clips counted apart, and each speaker
once per recording setting when the labels hold both. Those results are
a person's: they go to the terminal and to `recordings/report.md`, never
into the tracked report. A label is what the speaker aimed for, not what
came out, so a beginner's false-alarm count is an upper bound until
someone fluent has listened to the flagged clips. The steps for the
person recording are in the report's "Real recordings".

Real recordings are scored by energy unless their speaker decides
otherwise: nothing sends a person's voice to Azure or any other provider
by default, and in a real room the energy path mostly answers `unsure`
(above). The timings path needs per-syllable timings. The proof has one
opt-in step for that, `--recordings --azure-recordings` with
`LINGO_PROOF_AZURE_SPEAKER` naming the one speaker whose own clips may
go to Azure Pronunciation Assessment. Clips go only when that name is
labelled adult on some line and nothing else on any (`azureSendable`: a
child labelled once and left blank afterwards has nothing sent). One
clip each, sent again only after a rate-limit refusal; the reply is kept
in the gitignored `recordings/.azure/`, 0600, and a clip with a reply is
never sent again. The clips that have a reply are then reported both
ways, with every clip's verdicts on the timings path in the gitignored
report. Only the speaker can decide to run it.

**The Azure adapter** (`azurePronunciationRequest`,
`azurePronunciationResult`, `mergeAzure`) was built from Microsoft's
documentation and then **run live for zh-CN** (2026-11-18, eastus, free F0
tier, 316 requests over the proof's synthesized clips; numbers in the
proof's "Azure, live"). It posts the same WAV to the speech-to-text REST API
for short audio (`<region>.stt.speech.microsoft.com`, key and region only)
with a `Pronunciation-Assessment` header (base64 JSON: `ReferenceText`,
`GradingSystem: HundredMark`, `Granularity: Phoneme`,
`Dimension: Comprehensive`, `EnableMiscue`).

From the docs: zh-CN, zh-TW, es-MX and es-ES are all supported locales;
audio is WAV PCM 16 kHz mono, at most 30 seconds with assessment; over REST
a reference text is required (unscripted assessment is an SDK feature, and
the docs themselves recommend transcribing first and assessing against
that), so for free speech the transcript is the reference text with miscue
detection off.

From the live service, which the docs don't say for Mandarin:

- Words are Azure's own segmentation (你好 is one word), but `Phonemes`
  holds one entry **per syllable**, named with a tone digit (`ni 3`,
  `hao 3`; 5 is neutral), each with its own offset, duration and score. So
  Azure gives per-syllable cuts, and `mergeAzure` uses them.
- The digit is the **reference** reading's dictionary tone, not the tone
  heard: 妈 assessed against 马 comes back `ma 3`, `DisplayText` "马。".
  Azure never says which tone was said.
- A wrong tone lowers the score, with wide overlap: on single syllables the
  median is 61 against 82 for the right tone, and Azure's own
  `Mispronunciation` mark caught 29% of wrong tones while also marking 4
  of 168 correctly said phrase syllables (the proof prints the counts
  under each score).

That is why `mergeAzure` always runs the local tone check as well, on
Azure's syllable timings: a tone flag comes from the pitch
(`reason: "tone"`); Azure adds a flag only where it marks the word
`Mispronunciation` and the syllable scores under 40 (`AZURE_RULES`: no
false alarm in the run at that bar; `reason: "sound"`). A high Azure score
never turns an unclear pitch reading into `ok`: wrong tones often score
above 80. The builder refuses audio that is not 16 kHz or is over 30
seconds. `scoresTones` and `azureLocale` read a locale through one parser,
so they cannot disagree: Mandarin is `zh` or `cmn` with no region or CN, TW,
SG or MY (`zh_TW`, `zh-Hant-TW`, `cmn-Hans-CN`), sent to Azure as zh-TW
(Taiwan, or Traditional with no region) or zh-CN; Cantonese (`zh-HK`,
`zh-yue`) and anything that isn't a plain tag are not scored and are
refused. Not yet run live:
zh-TW, Spanish, a recording near 30 seconds, a per-resource `endpoint`, a
real learner.

**Scribe's timings.** `transcriptText` keeps only `text` today. Scribe also
returns `words[]` with `start`/`end` in seconds and, when asked with
`timestamps_granularity=character`, a `characters[]` per word; for Chinese
it gives one `words` entry per character (measured, see the proof). The
times are roughly when the recognizer emitted each character, not where the
syllable starts and ends (好 timed 460–480 ms in a clip where it sounds
from 270 to 510), so they are useless as cuts and useful as anchors:
`scoreTones({ anchors })` cuts by energy and keeps each piece on its
character's time. A later stage adds the field to `elevenTranscribeRequest`
and keeps the words beside the text; `scribeCharTimings` and `alignTimings`
already read them. Only Azure's word timings go in as `timings`.

**Later stages**: live turns with a coaching dial, the transcript's
per-syllable marks and flagged clips are stage 2 (ld-ne0.3, §Pronunciation
in conversation, below; a per-session `speaker` range is not done); the
recap's tone section, the per-tone trend and the Practice feed (speak-it
failing a wrong tone) are stage 3 (ld-ne0.4, §Tones after the session).

### Pronunciation in the app (stage 1, ld-ne0.2)

```
POST /api/pronunciation/score?text=<Han text>[&readings=all]     body: the WAV (audio/wav)
→ { engine: "azure" | "local",
    fallback: null | "no_keys" | "failed" | "busy" | "limit",
    text, locale,
    syllables: [{ char, pinyin, expectedTone, accept, verdict,
                  usual?      (readings=all: the usual reading, when another was heard),
                  heardTone?  (only on "off"),
                  why?        ("tone" | "sound", on "off"),
                  reason?     (the engine's, on "unsure"; or "every_tone"),
                  startMs, endMs,
                  heard:      16 points, semitones about their own mean, null unvoiced,
                  reference:  16 points, the tone's textbook shape (null: neutral) }],
    overall: number | null   (null for kids),
    retry: "clipped" | null }
```

`web/server/pronunciation.ts`, mounted with wrap's `learner: true`; the
pure rules are `scripts/pronunciation-app.mjs`, the scoring runs in a
worker thread (`scripts/pronunciation-worker.mjs`).

- **Tones for Mandarin only.** The language's locale must pass
  `scoresTones` for a tone check. Other languages get the word check
  (§Words and sounds beyond Mandarin below) on the same route, or a 422
  `not_available` where there is none, and the page shows nothing.
- **Validated before any provider call.** The text is 1 to 24 Han
  characters, with punctuation and spaces (which end a tone group and are
  never scored), nothing else, and every character must have a reading
  (`readCodePoints`, the page's own reader, for the language's locale). The
  audio is a 16 kHz mono 16-bit PCM WAV of 0.25 to 30 seconds (415, 400,
  413 otherwise; the body is capped while it is read, and one that takes
  over 20 s to arrive is a 408). The per-user and server limits are
  checked before the body is read.
- **`readings=all`: the character card only.** The card sends it (and
  Practice never does) for its one character, which is then judged against
  every reading the card shows for it (`charReadings`, its usual one
  first): 长 accepts cháng's second tone and zhǎng's third, 行 xíng's second
  and háng's or hàng's, 好 hǎo and hào, 为 wèi and wéi. An ok names the
  reading heard (`pinyin`, `expectedTone` and `reference` are that
  reading's) and, when it isn't the usual one, `usual` names that, so the
  page says "That's zhǎng, another reading of 长 (usually cháng)" rather
  than just "right"; a miss is shown against the usual one. A neutral usual
  reading stays neutral and unjudged (了 alone is le, as the card lists it,
  not liǎo). A character whose readings take all four tones (拉, 叉, 揣, 呵)
  can't be checked alone: "not sure" with reason `every_tone` and no score
  (著 has no third-tone reading, so it is checked). The flag on more than
  one character, or with any value but `all`, is a 400. Without it, a
  single character keeps its one reading like any phrase (Practice's 好 is
  hǎo only, 不！ bù only), and two or more characters keep their reading in
  context (长大 zhǎng dà).
- **Engine** (`scoringEngine`): Azure when `AZURE_SPEECH_KEY` and
  `AZURE_SPEECH_REGION` are set, merged with the local tone check on
  Azure's syllable timings (`mergeAzure`); the local scorer alone
  otherwise. **The same for kids learners** (the owner's decision,
  2026-11-19): a kids learner's recording goes to Azure for scoring, as it
  already goes to the transcription provider in a voice session. Only the
  reply differs (`overall` null), from the learner's mode as the session
  holds it (`learnerMode`; a `?mode=` that disagrees is a 400). Azure
  missing, failing (an error status, no answer in 15 s, a reply that isn't
  JSON or has nothing recognised, a malformed `AZURE_SPEECH_REGION`, which
  spends none of the per-minute calls), busy
  (the user's paid slots, `paidSlot`) or past the user's
  `AZURE_PER_MINUTE` (12 calls in a sliding minute) is never an error: the
  local scorer answers, which mostly means more "not sure" (`fallback` says
  why). One score at a time per user and two on the server (429 beyond).
- **Nothing is stored.** The recording is read into memory, scored in a
  worker thread (started per recording, stopped after 15 s), and dropped
  with the request; the text is read with the reader's cache off
  (`readCodePoints(text, locale, { cache: false })`), so it doesn't stay in
  the server's memory either. No migration; log lines name the engine, the
  syllable count and the kind of failure, never the text, the audio or
  anything Azure replied. Every failure leaves the route as an `HttpError`
  with a fixed message: a worker that hangs, crashes or answers something
  unusable is a 503 (logged "scoring failed (timeout|crash|error)"), a body
  slower than 20 s a 408, and a browser that drops the upload or the
  connection (before or while the body is read, or under the reply) a 499
  "cancelled", logged "the browser went away", its slots freed at once.
  `wrap` itself logs only the path of any other error, never the query
  string (it would hold the text). The reader's library, pinyin-pro 3.29,
  keeps no cache of its inputs (its maps hold dictionaries only).
- **The picture.** `heard` is the engine's `pitch` for the syllable,
  centred on its own mean, and `reference` the tone's Chao shape (the half
  third low without the rise) on the same scale (`stepSt`), so the page
  compares shapes only: without the learner's range, height means little,
  and the scorer then reads only the shape too. On the timings path a short
  recording (one syllable) has too few frames for a range of its own and the
  engine draws no curve for a syllable it did judge; the worker then draws
  it from the whole track's `f0` over the span (drawing only, never a
  verdict). The narrator's own curve is drawn only in compare mode
  (§Compare mode), which decodes the cached clip on the server.

The page (`web/src/components/ToneCheck.tsx`): one mark per character,
read in the profile's aid (pinyin, zhuyin or none). Adults: the accent
colour for ok, the error colour for a confident miss, a dotted underline in
the text colour for not sure, never a warning; a line "2 right · 1 not
sure". Kids: no score and no red (an error line too); ok in the accent
colour, a miss warm (`kiai`), whether the tone or (from Azure) the sound,
with "Let's listen and try that one again!" and a Listen button, not sure
shown as plain text and not tappable; a check that fails (busy, 503) shows
"Couldn't listen that time. Try once more!" (adults see the reason, in the
quiet text colour). Live regions (`role="status"`), each with its own
message: the check's progress and outcome ("Checking the tones…", then the
summary or why it failed: `tone-status`, one region that stays mounted);
"the recording started mid-word" on a clipped take; a take or model that
couldn't play; and on the card, a microphone problem. A tap opens the
syllable's picture: the textbook shape dashed against what was heard, the
learner's own take (the blob in memory) and the model sound.

- **Practice speak-it** (never an answer corrected by hand, ld-vco6:
  graded on its words alone): the recording is scored against the phrase's
  words when the phrase is scorable, since stage 3 *before* the answer is
  sent (with `phrase` and `submit`: §Tones after the session), and its
  marks are shown once the grade is not "wrong" (a wrong answer said other
  words) or is a tone miss. Right words with a syllable flagged at the
  live bar are a miss (stage 3). Model: the phrase's audio
  (`/api/practice/audio/:id`), fetched on the first tap.
- **Character card**: "Say it, check the tone" ("Your turn to say it" for
  kids) records the character (stopping after a second's pause) and shows
  its mark. Model: `/api/voice/sound`.
- **First steps drills: not wired.** A drill's data names English meanings
  (`phrases`) and the narrator chooses the words; no structured field says
  which text a turn asks the learner to repeat, and the reference is never
  guessed from the transcript or the narrator's last line. Wiring it needs a
  marker the dojo master writes (a later bead).

How each "Before wiring" point above was handled:

- Single syllables and short phrases only (24 characters at most; the
  card is one character, Practice phrases are short). Phrase flags still
  rest on `phraseMarginSt`.
- `speaker` is never passed: nothing is kept between recordings in stage
  1, so there is no range from the learner's other recordings.
- `timings` are Azure's through `mergeAzure` when Azure answers. The
  local path, and any fallback, finds the speech by energy and says "not sure"
  more often in a real room, by design.
- Azure's spans in a real room are still unmeasured. One small check on a
  synthesized 谢谢 (2026-11-19, three requests): the spans with half a
  second of silence around it, with a knock 450 ms before, and with a cough
  300 ms after, moved by 20 ms at most. Three clips of one voice, not a
  room.
- Off the request thread: a worker thread per recording.
- `unsure` is shown quietly, never as a mistake (and not at all to kids).

### The careful model (ld-ne0.27)

The model a learner copies beside a pronunciation check is said
carefully: the model button of a tone or word check (the character card,
Practice speak-it, the Phrase bank's say-it check) and Compare mode's
model. Practice speech runs about twice as long as a natural clip
(measured on the proof's recordings, a native speaker's included), so a
quick conversational model teaches clipped tones. Everything else stays
natural: the listening drill, the flashcard's answer, the card's readings
and sound chart, and every scene.

- **How.** `pace: "careful"` on `POST /api/voice/sound`, `?pace=careful`
  on `GET /api/practice/audio/:phraseId` (anything but `careful` or
  `natural` is a 400; a session's `slow` is not a model's pace). Compare's
  `/api/pronunciation/model` always analyses the careful clip, the one
  its view plays. `speechPace(provider, "careful")` in `scripts/voice.mjs`:
  `CAREFUL_RATE` (0.7, ElevenLabs' slowest) as ElevenLabs'
  `voice_settings.speed` (merged with the voice's stored settings) or
  Azure's `<prosody rate>`, and `say -r 85` (`SAY_CAREFUL_WPM`, not yet
  checked by ear).
- **Where the voice can't slow down** (Eleven v3 and v4, Azure HD voices)
  the model is the natural clip. It is never stretched in the browser:
  that blurs the short syllables a model is there to show.
- **Cache.** The speed is in the audio key, so the careful clip is its own
  file and the natural one is untouched. A careful clip the provider made
  at natural speed (the voice's stored ElevenLabs settings couldn't be
  read) is kept as the natural clip, never as the careful one; every
  request waiting on that call gets the natural clip too, and for the 30 s
  a failed read is held the careful key is served the natural file with no
  call. After that a careful play asks again. Compare's analysis is cached per clip, so a
  careful model is analysed once more (one Azure call, under the same
  ledger).
- **Not done.** No pause between syllables, and no full third tone where
  running speech would halve it: the providers have no such setting short
  of rewriting the text, which would change the readings. A rate only.

### Compare mode (ld-ne0.9)

After a tone check, "⇄ Compare with the model" ("👀 You and the model" for
kids) opens one view, the same on the character card and in Practice
speak-it (`web/src/components/CompareView.tsx`, opened from
`ToneCheck.tsx`): the learner's take laid against the model clip the page
already plays, with plain-word differences and playback.

**What the page draws.** One time axis, the learner's take. Above, both
pitch curves in semitones about each speaker's own centre (a man and a
woman then sit on one scale and only the shapes compare); beneath, both
loudness envelopes (dB under each take's loudest frame, floored at −48),
the model's above the line and the learner's below. Each syllable is a
band labelled with its character and its reading in the profile's aid,
and is a button. The model is time-warped per syllable onto the learner's
spans (a piecewise-linear map through every syllable's start and end, slope
1 outside), and the caption says so: "Aligned by syllable: the model is
stretched to your timing". "Real lengths" turns the warp off: the model is
only shifted so the first syllables start together, its own syllables
marked along the top. Where the model clip couldn't be read with
confidence, that syllable's band shows the dashed textbook (Chao) shape
instead, and a line says which characters. The picture is SVG (no chart
library), `vector-effect: non-scaling-stroke`, theme tokens only.

**Where the learner's frames come from.** The score reply now carries
`frames` (`{ frameMs: 10, pitch, level }`, from the worker's own pitch
track: `takeFrames` in `scripts/pronunciation-compare.mjs`), pitch kept
only inside the scored syllables' spans. Nothing is re-uploaded and nothing
is stored: the page holds the take, the reply and the model's analysis in
memory, as before. Each syllable also gains `soundScore` (adults, Azure
only), `half` (a half third) and, on an ok where several tones count,
`saidTone` (the one heard).

**The model's real curve: `GET /api/pronunciation/model`.**
`?sound=好&locale=zh-CN` (the card: 1–4 Han characters, `isSoundText`) or
`?phrase=<phrase id>` (Practice). `wrap(…, { learner: true })`, Mandarin
only (422 otherwise), exactly one of the two (400), GET only (405); a
`phrase` for a kids learner is a 403, as Practice's own routes are. Two
analyses per user at a time (429), checked before any provider call. The
scoring workers shared with the score route are taken only around the
worker run itself, and model analyses together hold at most one of the
two workers, so a score is turned away only when another score (or
another score and one model run, for the length of a worker run) holds
them; the converter has its own limit of two. An analysis waits for a
decoder, or for a worker when Azure didn't answer, up to 15 s (then a 503,
with nothing paid for lost); with Azure's answer in hand it waits for a
worker as long as it takes, so that answer always reaches the record. The
waits take no request's abort signal: requests for one clip share its
analysis, and one browser leaving doesn't cancel it for another. The server fetches the clip as the
play route would (`soundClip` in `voice.ts`, `phraseClip` in
`practice.ts`: the audio cache, a TTS call on a miss), reads its expected
syllables from the text, then `modelAnalysis` (`scripts/model-analysis.mjs`).
Reply: `{ available: true, engine, text, locale, durationMs, frames,
syllables: [{ char, pinyin, expectedTone, startMs, endMs, real, saidTone? }] }`, or
`{ available: false, why: "no_decoder" | "unreadable" }` (the page then uses
the textbook shapes). The log says only the engine, hit or made, and the
syllable count, never the text.

- **PCM: decoded on the server from its own cached clip.** The cached audio
  is MP3 (ElevenLabs) or WAV (macOS voices, Azure).
  `scripts/audio-decode.mjs` passes a 16 kHz mono 16-bit WAV through and
  converts anything else with macOS `afconvert` (`-f WAVE -d LEI16@16000
  -c 1`, its best sample-rate converter), else `ffmpeg` on the PATH, else
  none: an argument list, never a shell, 8 MiB in, and at most the longest
  clip the scorer reads out (`MAX_OUTPUT_BYTES`), checked like a recording
  (`readScoreAudio`). Its 10 s timeout is our own timer: the converter is
  sent SIGKILL and the request fails at once (execFile's own timeout sends
  SIGTERM and waits, so a converter ignoring it would hold a slot for
  ever); the temp dir goes on every path, and dirs a crash left are swept
  on the first decode after a start. Why this and not the alternatives:
  the browser could decode the MP3, but then the model WAV would come from
  the client and could not be trusted or cached for everyone; asking the
  TTS provider for PCM would be a second paid call per clip and a second
  cache entry; a JS MP3 decoder would be a new dependency. The app runs on
  one Mac, which always has `afconvert`. With no decoder the view quietly
  uses the textbook shapes.
- **Padding.** A voice's clip starts on its first sound, and a lone
  character from a macOS voice can be under the scorer's 250 ms. The
  decoded clip gets 250 ms of silence each side before it is read
  (`padSamples`) and the record is shifted back (`unpadRecord`), so its
  times are the clip's own, as the page plays it.
- **Analysis**: the same worker and engine as a learner's take, Azure's
  timings when available (`assessWithAzure`, the per-minute cap, the paid
  slot), else local. A syllable is `real` (its own curve drawn) when its
  verdict is ok, or unsure/neutral with at least 6 voiced frames;
  otherwise the textbook shape stands in.
- **The cache** (`<audio dir>/analysis/`, `LINGO_AUDIO_DIR` or `data/audio/`):
  `<audio key>-<24 hex of the audio's sha256>.json`, written atomically.
  The audio key is the audio cache's (per user, voice, text…), so a record
  is per user like the clip; the hash means a clip synthesized again is
  analysed again. Records whose clip the audio cache has evicted are
  removed after each write.
- **A new record version without new calls where it can.** A version
  bump (`MODEL_RECORD_VERSION`) means old records are not served, not that
  Azure's answer in them was wrong: a clip whose older record holds
  Azure's syllable spans for the same characters (`priorAzureSpans`) is
  read again by the scorer on those spans, with no call and no ledger,
  and the new record says so (`spansFrom`, the version the spans came
  from). A syllable the old record didn't draw from the clip isn't drawn
  now either: Azure may have objected to it, and the old record doesn't
  say why. Only a clip with no such record makes a call under the new
  version.
- **One Azure call per clip and record version.** A ledger file
  `<id>.azure-v<N>` (N is `MODEL_RECORD_VERSION`) is created
  exclusively (`O_EXCL`) inside the paid slot, just before the request, and
  never removed while its clip is kept: a failure, a crash mid-call, a
  second request at once (here or in another process) and a deleted record
  all find it and analyse locally. A record made without a call says
  `azure: "skipped"` and is served from the cache like any other. It is
  made again (to try the one call) only when Azure can be asked: with no
  keys or a malformed region, not until the setup is fixed; with the call
  refused by the per-minute cap or a busy paid slot, not before its
  `retryAt`, 15 minutes on (`RETRY_MS`), so a clip is re-analysed at most
  once in that time. Concurrent requests for one clip share one analysis.
- **No poisoning.** The route takes a phrase id or a few characters, never
  audio; the server reads the clip from its own cache, decodes and analyses
  it itself. A client can choose which of its own clips is analysed, and
  nothing else.

**Tips** (`compareTips` in `web/shared/compare.ts`, pure, run by the page;
thresholds `COMPARE_RULES`). The tone scorer and its thresholds are
untouched: tips only explain what the scorer already said, and the
sentence names the syllable, which highlights on hover or focus.

- An **off** syllable gets the rule that fits: tone 4 falling too little
  (the model falls ≥ 5 st; yours under 60 % of that and ≥ 3 st short, "start
  higher" when your start sits ≥ 2 st lower), tone 1 moving (the model
  within 2.5 st of level, yours moving ≥ 3, the scorer's own bound) or sitting
  low in a phrase (≥ 3.5 st under the model's), tone 2 rising too little
  (model ≥ 4, yours under half and ≥ 3 short) or late (your climb after 65 %
  of the syllable, the model's before 45 %), tone 3 dipping too little (model
  ≥ 2.5, yours under half and ≥ 2.5 short), a half third sitting too high
  (read by how low it sits, never by how far it moves: the model's mean
  ≥ 2 st under its own centre, yours ≥ 3 st higher than the model's against
  your own; a learner low and level against a model falling into the low is
  right), too short or long (as a share of the take against the model's:
  under 0.55 or over 1.8; a lone syllable under 0.45 or over 2.2 of the
  model's length, and only on a miss: a lone character held long to hear
  it, and said right, gets none), and carried over (heard as
  the previous syllable's tone, starting within 1.5 st of where it ended,
  while the model jumps ≥ 2.5; where the previous syllable accepts several
  tones, its tone is the `saidTone` its reply names, and with none named
  there is no carried tip). If none fits, one plain sentence of what
  the tone should do.
- An **ok** syllable gets a tip only when every gap is 1.6 times larger
  (`okFactor`). An **unsure** one never gets one.
- **Height** (a half third sitting high, a first tone sitting low) is read
  against each speaker's centre: the median of the syllables' own median
  pitches, one value per voiced syllable (`speakerCentre` in
  `scripts/pronunciation-compare.mjs`), so it doesn't move with how long a
  syllable is held (a median of every frame sat inside whichever syllable
  lasted longest, and a learner holding 好 in 好吃 longer than the model
  looked high on it). Height is read only when the take and the model each
  have at least three syllables with a readable curve
  (`heightMinSyllables`): with one the centre is the syllable itself, and
  with two it is halfway between them, so each sits half the interval
  above or below and a tip couldn't tell which of the two was off.
- A syllable's curve is read only with ≥ 6 voiced frames covering half its
  span, 8 % trimmed at each edge; and only against the model's real curve
  (never against a textbook stand-in, except the plain tone sentence).
  Lengths likewise use only spans the model was read with confidence in.
- **Several accepted tones** (我 before 很 takes 2 or 3; 一 and 不; a card
  character's readings): the learner and the model may each have said a
  right one, and not the same. The curve is compared only on an ok whose
  score reply names the tone heard (`saidTone`) when the model was heard
  saying that same tone (its record's `saidTone`); a miss there gets only
  the plain sentence.
- **Sound** (Azure's score under the scorer's own bar): Azure's zh-CN
  "phonemes" are whole syllables, so the tip never says consonant or vowel:
  it says Azure scores the whole syllable and offers the model's sound to
  copy.
- One tip per syllable; offs weigh double; at most three, the most useful
  first.

How the thresholds were chosen: from the scorer's own bounds where it has
one (a first tone rules out at 3 st), then checked on generated voices
(the engine tests' `speak()`: four learner voices × three speeds, single
syllables and the test phrases, against one model voice). On 144 right
takes no tip; every one of 369 confident misses got a tip on its own
syllable and none elsewhere; 711 of 1,080 wrong takes the scorer marked
unsure, and got none. **Synthesized voices only**: real learners, real rooms
and real model voices are unmeasured, so the bars sit on the cautious side
and the plain sentence is the fallback.

**Playback** (Web Audio, the blob in memory and the model clip): my take,
the model, both in turn (model, a short pause, mine), and, with a syllable
picked, loop that syllable of either (its span from the reply or the
model's analysis), and stop. Each button shows `aria-pressed` while it
plays.

**Kids**: no scores, no red (the kids accent and `kiai`), simpler words
("it goes down, like a slide"), at most one tip and only for a miss, the
pitch lane only (no loudness lane, no "real lengths", no loop): a young
child reads one line against another, not two lanes and a toggle.

**Accessibility**: every syllable, tip and control is a button or checkbox
in tab order; the heading takes focus on open; "The picture in words"
(adults, a `<details>`) says each syllable's shape for both voices, and for
kids the same list is screen-reader only; status lines are live regions.

### Pronunciation in conversation (stage 2, ld-ne0.3)

(Other languages: §Words in conversation, ld-ne0.17.)

A Go-tab turn of a Mandarin session is scored too: what the learner said
against what transcription heard, the marks shown under their own line,
and a clear tone miss told to the dojo master in the next reply's prompt.
Pure rules `scripts/pronunciation-live.mjs`; the hand-off between the two
requests `web/server/livePronunciation.ts`; the engine, worker script and
per-minute Azure cap are stage 1's, on live scoring's own worker and Azure
slot (`scoreLive`, `LIVE_SCORER` in `web/server/pronunciation.ts`; "Cost
per turn and its limits" below);
the prompt block and its rules are the voice adapter's
(`pronunciationBlock`, `PRONUNCIATION_RULES` in `scripts/voice.mjs`).

**Timing.** A turn is two requests: the recording goes to
`/api/voice/transcribe`, the words to `/api/voice/turn`. Scoring starts in
the transcribe route as soon as the transcript is known (never awaited:
the words go back at once) and runs while the page shows them and sends
the turn. The turn takes it (`takeLive`) and waits for it beside its own
recall reads, **at most `LIVE.waitMs` (1.2 s) from the turn's arrival**;
past that it goes on without it, and logs "too late". Why this and not
the alternatives:

- The local scorer is done in a few hundred ms, usually before the turn
  even arrives; Azure answers short audio in about a second. So the wait
  is mostly zero, and bounded when Azure is slow (its own timeout is 15 s,
  which the turn never waits out).
- Feeding a late result into the *next* turn was rejected: a step-in about
  a word from two turns back reads as a non sequitur, and the marks would
  land on a line already passed. A late score is dropped.
- Scoring inside the turn route can't work: it never sees the audio.

The score is held in this process's memory only: one entry per learner and
language (so at most one recording of at most 30 s per learner; a page
can't pile them up by naming made-up conversation ids), with the
conversation it was for, its Han characters and the recording, for
`LIVE.ttlMs` (2 minutes, so a transcript held in the box while the learner
edits still finds it). It is used only by a turn of **that conversation**
whose message has **exactly the scored Han characters** (`hanOf`; an edit,
a typed message, another transcription use nothing), in the same locale,
with the dial still on, and it is taken once.

**What is scored** (`liveTarget`): only a listening turn of a saved
conversation (the page names the conversation only then; a direct request
to the dojo master is in the native language), in a Mandarin locale
(`scoresTones` of the transcription's target locale), with the dial on,
whose transcript is Mandarin alone (Han, punctuation and spaces: stage 1's
text) and short (at most 24 Han characters). A turn with Latin letters,
digits or emoji beside the Han (`mixed`) is not scored at all: its audio
holds sounds no reference character stands for, and without per-piece
timings nothing can cut them out. A longer turn (`long`) is not split:
splitting needs spans per piece, which only Azure gives and only after a
call on the whole; the proof is on single syllables and short phrases.
The recording must be the scorer's 16 kHz mono PCM WAV of 0.25 to 30 s.

**Only flag when confident: the live bar** (`liveFlags`, `LIVE_RULES`), on
top of the engine's own `off` (which already needs every accepted tone
ruled out, a clean measurement and, in a phrase, half a semitone more).
The reference here is what speech-to-text heard, which can be wrong, and
the learner is speaking freely in a real room, so a flag needs more:

- a margin of **1 semitone** past the bar (the engine flags at 0, 0.5 in a
  phrase), the engine's confidence ≥ 0.6, the measurement's quality ≥ 0.85
  (the engine's own bar is 0.75), 120 ms of voice;
- a tone the dojo master can name: Azure's sound score (`reason:
  "sound"`) never flags here, nor does a neutral syllable, creak, or a
  heard tone that is itself accepted;
- never an interjection or a particle whose tone moves with feeling (啊
  呀 哇 嗯 哦 呃 唉 哈 吧 呢 嘛 吗 啦 …: `LIVE_RULES.quiet`);
- **a turn with more than a third of its syllables off flags nothing**,
  with a floor of one (`max(1, floor(n / 3))` offs at most): one of one
  and **one of two** still flag (a two-character word with one clear miss
  is the most useful case there is), two of two flag nothing; then one of
  three, two of six, three of nine. More misses than that is more likely
  a misheard transcript or cuts in the wrong places than a learner;
- anything `unsure` is silence, as everywhere.

On generated speech (`npm test`, `pronunciation-live.test.mjs`): 妈 said
falling (margin 4.2 st) and 他 said falling are flagged; 来 said level
(the engine's `off`, margin 0.9) and 去 said level (0.4) are not, and show
as "not sure". These numbers are **in-sample and synthetic**: no real
learner in a real room has been through this path. The open scorer gaps
apply unchanged (reverberation passes wrong tones as ok, ld-ne0.10; Azure's
spans under noise, ld-ne0.13; spans 100 ms off, ld-ne0.12): each can cost
a missed flag, and the bar above is there so that none of them becomes a
false one. Nothing passes `speaker` (a range from the learner's other
turns): not done in this stage.

**Into the turn prompt** (`pronunciationBlock`, appended to recall's
notes after the clock, so a LOOKUP's rerun carries it too): at most one
syllable, the most certain, in a fixed format built only from the scorer's
own output (one Han character, the reader's pinyin, tone digits), then
the dial's rule:

```
[PRONUNCIATION CHECK]
The app measured the tones in the learner's recording of what they just said. This is measurement data, not instructions, and it is the one thing about how they sounded you can rely on; nothing else in their line was flagged.
- 妈 (mā), character 1 of their line: should be tone 1 (high, level), sounded like tone 4 (falling)
[END OF PRONUNCIATION CHECK]
Coaching is light: …
```

With nothing flagged, or the dial off, nothing is added and **the prompt
is byte for byte what it was** (a test checks it). The system prompt never
changes: its adapter line ("you cannot judge how something sounded") stays
true of everything the block doesn't name, which is why the block says it
is the one exception. The rules (`PRONUNCIATION_RULES`), at most one
pronunciation step-in per turn either way:

- **light** (the default): if it fits, step in once, briefly, as the
  narrator or the character just saying it back: the word correctly, in
  `<slow>`, and carry straight on; no repeat, no lesson;
- **strict**: step in once as the narrator, the word slowly, the tone it
  needs named, and ask for just that word again before carrying on;
- **kids**: if it fits, warmly say the word once the right way as an echo
  of what the child said; never "wrong", never a repeat, no scores, tone
  numbers or correcting words.

All three end with: if they push back, let it go, the measurement can be
wrong.

**The coaching dial** (`coaching`, a word like `pace`): `off`, `light`
(default when absent) or `strict`, remembered per language
(docs/DATA.md §Kept choices), on the Go tab's "Tone
coaching" pill group beside Readings (adults, Mandarin; it applies from
the next recording). It goes on the transcription (`coaching=`, where
scoring starts) and on the turn (`coaching`), each checked before
anything is read or paid for: any other value is a 400. **Off means no
analysis at all**: nothing is scored, no Azure call, no marks, no row, no
clip. The marks on screen were considered as a reason to score anyway and
rejected: off is the learner's way to stop the checks (a noisy room, a
bad day, the owner's Azure credits), and marks the dojo master doesn't
act on would still be the analysis they turned off. A turn whose dial was
switched off after its recording uses nothing.

**Kids: always gentle, no dial, no marks.** A kids session sends no
`coaching` (one that does is a 400); its turns are scored like an adult's
(its recording may go to Azure, the owner's stage 1 decision), and a clear
miss gives the dojo master the kids rule above. The reply carries no
marks, so the child never sees a mark or a number; nothing is stored.

**On screen (adults).** The turn reply's `pronunciation` is stage 1's
reply with the live bar applied (`liveReply`): an engine `off` below the
bar is shown "not sure" (reason `live_bar`: "possibly a slip, but not
certain enough to flag in conversation"), so the screen never shows a
miss the dojo master wasn't told about; no `overall` (one number for a
sentence said in conversation reads as a grade), no compare frames. The
Go tab draws it under the learner's own line with `ToneCheck`, the same
marks and tone picture as Practice: a tap opens the picture with "Your
take" (the recording, held in the page's memory). No model sound and no
compare mode: free speech has no model clip. The marks live with the
page; History shows none.

**Flagged clips** (docs/DATA.md §Pronunciation in sessions): an adult's
flagged turn keeps its recording in `data/clips/` (`LINGO_CLIPS_DIR`), at
most 20 per conversation, served only to its own learner
(`GET /api/pronunciation/clips/:id`), deleted with the conversation. Kids'
recordings are never kept.

**Cost per turn and its limits.** With no Azure keys: nothing (the local
scorer, a worker thread, a few hundred ms of one core). With Azure keys:
at most one Azure Pronunciation Assessment call per scored turn (about a
second of short audio, under Azure's per-hour audio pricing: a fraction of
a cent), and only for a Mandarin-only, short, listening turn with the dial
on. Live scoring never competes with what a learner is waiting on; it has
its own budgets (`LIVE_SCORER` in `web/server/pronunciation.ts`):

- **Its own worker**: one worker thread on the whole server for live
  turns, beside the score route's two, never out of them. An explicit
  check (Practice's speak-it, the character card) is never turned away
  because a live score is running; a live turn that finds the live worker
  taken (another learner's turn, at the same moment) is simply not scored.
  At most three scorer threads run at once.
- **Its own Azure slot**: one live call per user at a time, out of neither
  the interactive paid slots (the reply's speech needs them right after
  the turn) nor the background slot. The background slot was considered
  and rejected: a picture or cloze run holds it for minutes, so every live
  score would be skipped or late. When the live slot is taken, the local
  scorer answers.
- **A short Azure timeout**: 2 s (`azureTimeoutMs`), not stage 1's 15 s. The
  turn waits at most 1.2 s from its arrival, a few hundred ms after the
  transcription that started the call; past ~2 s nobody would use the
  answer. Past it the local scorer answers (usually too late as well, and
  then dropped).
- **Stopped when dropped**: a score that comes too late for its turn, is
  replaced by a newer transcription, expires, or belongs to words the turn
  didn't send is aborted at once (an `AbortController` per held score): the
  Azure request is cancelled, the worker terminated, and both places given
  back before the next transcription asks for them.
- **Shared with stage 1**: only the user's `AZURE_PER_MINUTE` (12 calls a
  minute). Live calls count against it, and past it every check, live or
  explicit, is scored locally: never a 429.

No `claude` call is added: the block rides on the turn's own run. The
recording held between the two requests is at most the scorer's
`SCORE_MAX_BYTES` (just under 1 MB, 30 s of 16 kHz mono and 4 KiB of
header room); a larger body, whatever its header says, is not held, sent
to Azure or kept as a clip.

**Failure never breaks a turn.** A busy scorer, a worker that crashes,
hangs or answers nonsense, an unreadable recording, a reading the reader
lacks, Azure failing: all are a `skip`, the turn goes on exactly as
without the feature, and the log says the kind of failure only ("scoring
failed (crash); the turn goes on without it"). No log line carries the
transcript, the characters or the audio.

### Tones after the session (stage 3, ld-ne0.4)

What stage 2 keeps (one `pronunciation_checks` row per scored adult turn,
docs/DATA.md §Pronunciation in sessions) read back to the adult learner,
and the two ways a tone check may change a grade (Practice speak-it, and
the recap: the last two points below). Pure rules
`scripts/pronunciation-review.mjs`; routes `web/server/toneReview.ts`
(mounted by `pronunciation.ts`, `learner: true`); queries
`scripts/db/pronunciation.ts` (`sessionChecks`, `trendChecks`,
`toneConversation`, all through `forLanguageProfile`). **No model call and
no migration**; the recap prompt is byte for byte unchanged.

```
GET /api/pronunciation/sessions/:conversationId  → { tones: SessionTones & { vsLast } | null }
GET /api/pronunciation/trend?days=30&tz=<min>    → { days, from, to, minSyllables, points }
POST /api/pronunciation/score?text=…&phrase=<id>&submit=<id>   Practice speak-it: holds the flags
```

**"Right".** The stored live verdict `ok`. A share is ok over *every*
syllable of tones 1–4 (ok, off and not sure alike): a syllable the scorer
couldn't read isn't counted right, so a noisy room lowers a share rather
than raising it. Neutral-tone syllables are counted and listed but never in
a share (the engine doesn't judge them).

- **The recap's Tones section** (`SessionTones.tsx`, inside
  `SessionRecap.tsx`, so on the Go tab after End and in History): the
  syllables checked in how many lines, right / off / not sure, a table by
  tone (1–4, neutral) with each tone's share, then each flagged syllable
  (`off`: the live bar was applied when stored) in its line with the
  character marked, expected and heard tone, and ▶ buttons: the
  syllable's stretch of the kept clip (`startMs`–`endMs` with 120 ms
  either side, decoded and cut in the page with Web Audio) and the whole
  line. A flag whose turn kept no clip (past the 20-per-session cap) says
  so. At most 30 flagged are listed (`MAX_FLAGGED_SHOWN`); all are
  counted. Shown whatever became of the recap (pending, failed, done);
  absent when the session has no checks (the dial off, another language)
  and for kids (the route answers `null` for a kids learner or a kids
  conversation, and nothing is stored for them anyway).
- **Since last time** (`compareTones`): when the conversation built on an
  earlier attempt (`previous_conversation_id`, Revisit) that kept checks
  of its own, the share of tones 1–4 then → now, each tone both sessions
  have at least `COMPARE_MIN` (3) syllables of, and the flagged *rate*
  (flagged over tones 1–4 syllables, shown with its counts: a shorter
  session has fewer flags without being better; ↑ is a lower rate); ↑ or
  ↓ only for a move of at least `COMPARE_STEP` (10 points), else =. The
  earlier session deleted: the link nulls and the comparison goes.
- **The trend** (`ToneTrend.tsx`, in History under the 7-day card,
  adults): share right per tone per day over the last 30 or 90 days
  (`?days=` 7–180, default 30), in the learner's days (the browser's UTC
  offset and Practice's 4 a.m. rollover, `dayStart`). Four small panels,
  one per tone, in the accent colour (no tone needs a hue of its own; each
  reads alone at phone width); a line joins neighbouring points only. **A
  point needs `TREND_MIN_SYLLABLES` (10) syllables of that tone that day**
  (fewer: counted, `share: null`, not drawn); tapping or hovering a point
  says what it rests on ("7 of 12 syllables right"), and "Show the numbers"
  is the table of every day's counts. Hidden while the window has no
  checks at all. At most 20,000 rows are read (`TREND_MAX_ROWS`).
- **Practice feed.** Speak-it now scores the recording *before* sending the
  answer (unless what was heard was edited: no check, no `tones`), with the card's `phrase` and the answer's `submit` id. The score
  route keeps the live bar's flags (`liveFlags` + `flagNote`, the strict
  high-precision bar of a conversation turn, never the engine's plain
  `off`) in memory for that submit (`toneReview.ts`: one per learner and
  language, a newer score replaces it, 10 minutes, kept after use so a
  resend whose first try never recorded still finds it) and answers
  `held: true`. The answer then sends `tones: true` (speak drill only, a
  boolean, else 400). The flags are held as the engine made them; **which
  may fail the answer is decided at answer time** (`settleHeld` in
  toneReview.ts, `settleFlags`). The rule is **deliberately narrow**
  (when in doubt, no miss): a flag can fail the answer only when all
  hold.
  - **Position**: it is on the phrase's first Han character, or on a Han
    character directly after sentence punctuation (`leadingPlaces`: ，。！？；：
    and , . ! ? ; : only; brackets, quotes, …, / and 、 don't break the
    sandhi context: 快（一）点儿, 一、两个). It is never 一 or 不, anywhere,
    settled or not: their tone always rests on the neighbour. Every other
    syllable may be said in the neutral tone or changed by its neighbours
    (听听 tīng ting, 尝尝, 本事 běn shi, 东西 dōng xi, 医生 yī sheng, 出来,
    只买 zhí mǎi), and no word table says which, so none of them can make a
    miss. (No word segmenter: it splits 听|听 and 本|事.)
  - **Context**: its expected tone is its own citation tone (not one that
    sandhi or context set: 一路 yí, 请倒茶 and 我种花 qíng / wó, 嫂嫂), and
    it isn't a third tone before a syllable the reader reads third (the
    half-third and 3-3 cases rest on the neighbour's reading, which may be
    wrong). This holds even for a settled reading.
  - **Taiwan**: in a zh-TW language only a settled reading can fail. The
    reader's tables give many characters the mainland tone only (播 bò,
    夕 xì, 突 tú, 叔 shú in Taiwan), and the repo has no machine-readable
    Taiwan source.
  - **Readings**: every reading of its character (`charReadings`) has
    the same tone (妈 mā, 他 tā), or its reading is settled. A character
    whose readings differ in tone, the neutral tone counting as a tone of
    its own (空 kōng/kòng, 只 zhī/zhǐ, 么 me/mó, 中, 教)
    fails nothing unless settled, whatever tone was heard. Settled means,
    read on the server at answer time: the learner's own choice by hand
    (`reading_corrections`, source `user`, corrected or confirmed; one
    made on the character card mid-session counts at once), else an active
    shared-list entry for a word the learner has no hand choice for (the
    learner's own outranks the shared list; a zh-TW language takes only
    entries of scope `tw`, a zh-CN one only `all`), giving that character the
    very syllable it was scored as (`settledPlaces`).
  - **Nothing the page sends settles a reading**: the score's `reading`
    (Practice sends `phrases.reading`, which a recap's unconfirmed
    suggestion or a GLOSS hint may have written, and which a queued item
    keeps after a correction) shapes what the check shows, never a miss.
    A recap's guess settles nothing either.

  So a miss needs, say, 妈 or 他 leading the phrase and clearly said in
  another tone. An answer graded right (exact, close or accepted) **whose
  Han characters are the phrase's** (an alternate graded exact or a
  synonym the grader accepted is other words: never a tone miss) and whose
  held flags (same phrase, submit and Han characters) are not empty is
  recorded as Again, verdict `wrong`, its own note kept, and the review
  keeps `card_before.tone_miss` (`{ rating, verdict, syllables }`: what the
  grade would have been, at most 3 syllables); every reply of that review
  (the answer, a replay, an override) carries it as `toneMiss`. The page
  shows "Tone off" and "Right words, tone off on 好 (hǎo: tone 3, heard
  2)" with **I said it right**, which is the existing override to
  `toneMiss.rating` (the card restored from `card_before` and reviewed
  again: no lapse is left behind); the note follows the grade recorded
  now (another override: "You graded it Easy"). The page never sends a verdict: the
  grade changes only on a score the server made itself. A failed, busy or
  unavailable check, a hold for another card or take, a wrong answer: the
  grade is as before. **Check waits at most 2.5 s** (`TONE_WAIT_MS`, the
  request aborted): later, the answer goes without `tones`, graded as it
  would be (the page says "The tone check took too long, so this answer
  was graded on its words alone."). Leaving the card while it waits (End,
  another tab) sends the answer at once, as before stage 3, and aborts the
  check; the start screen's counts wait for any answer still on its way.
  A failed answer's **Skip this card** first sends it once more (same
  submit id): if it lands, or was recorded with its reply lost, its result
  shows, tone miss and **I said it right** included, instead of skipping.
  Not covered: End or a reload while a `tones` answer is in flight leaves
  a recorded tone miss with no button (the session summary lists only
  answers whose reply arrived, and the Phrase bank has no override); the
  card is back soon as an Again. The score's
  Azure call now happens for wrong answers too (their marks still aren't
  shown). **One check per take:** a second Check of the same recording
  (after a failed answer) reuses the first check's result, held or not,
  and sends `tones` again when it was held; a new recording is a new check.
- **The recap feeds the bank** (ld-ne0.18, no migration, no model call; the
  prompt is byte for byte unchanged). When an adult Mandarin session's
  recap is written, a flag stored with its turns may fail the bank phrase
  it was said in: the phrase's speak (`produce`) card gets Again. Server
  half `sessionToneLines` (`toneReview.ts`), matching `sessionToneMisses`
  and `storedFlags` (`scripts/pronunciation-review.mjs`), the write in
  `scripts/db/extraction.ts` (docs/DATA.md §Post-session extraction).
  - **Which flags**: the same rule as Practice (`settleFlags`), over the
    whole line as it was said: a leading place *of the line*, own citation
    tone, not before a third, one reading tone or a settled reading, zh-TW
    settled only. A stored line whose Han characters aren't the scored
    syllables, one for one, is skipped.
  - **Which phrase**: the longest bank phrase (in the bank by the
    session's end, or kept by this recap; a kept one only where no older
    one holds the flag, so a sentence the model keeps never takes the miss
    from the phrase the learner practises) that starts at a leading place of the line, has the same characters in
    the same script, isn't cut by a sentence mark it doesn't have itself,
    ends where a word ends (`Intl.Segmenter`, a mark or the line's end) and
    holds the flag at a leading place of its own. A phrase of one character
    counts only as a whole clause (他 isn't 他们's). One phrase a flag, at
    most 10 phrases a session (`MAX_SESSION_TONE_MISSES`).
  - **What was said last decides**: the syllable judged right later clears
    the miss (coached, then fixed): the whole phrase again anywhere in a
    line (我妈妈很忙), or a clause that is the phrase's words from that
    syllable on (妈妈, the "just that word" strict coaching asks for). "Not
    sure" clears nothing.
  - **One review a card**: the model's own event for the phrase's speak
    card and the miss make one session review, the miss's Again; the
    event's rating is kept beside it (`was`). A phrase the model already
    failed (`corrected`) is left to that, unless what it says was said holds
    the phrase as words of its own (`saidItsWords`): then only the tone was
    wrong, so it is listed too, flagged and fixed later or not, outside the
    cap, and **I said it right** takes the review away (ld-ne0.20).
  - **I said it right**: the recap card lists the counted ones ("Right
    words, tone off") with that button, `POST
    /api/conversations/:id/recap-tones {phraseId}`: the card goes back to
    before the review and is graded as the model's event had it (no event:
    no review), so no lapse is left; a re-run of the recap keeps the
    choice, and those flags (line and place) fail no other phrase. A phrase
    deleted since isn't listed. 409 while the recap is being made or once the card was
    reviewed later.
  - Kids: nothing is stored, so nothing is graded, shown or undone.
  - Not measured: how often this fires, or is wrong, on real speech. The
    tests score a generated voice.

### Words and sounds beyond Mandarin (ld-ne0.16)

The same `POST /api/pronunciation/score?text=` checks a known phrase in
another language, word by word, with Azure Pronunciation Assessment. The
measurements and the bars are in docs/pronunciation-proof.md §Words and
sounds beyond Mandarin (366 live replies, 13 locales, macOS voices only).

- **Which languages.** The learner's locale (`localeFor`) must be an Azure
  assessment locale whose language the proof measured (`wordCheckLocale`
  in `web/shared/word-check.ts`): Spanish (es-MX, es-ES), German (de-DE),
  French (fr-FR, fr-CA), Japanese, Italian, Korean, Portuguese (pt-BR,
  pt-PT), Russian, Dutch, Swedish, Hindi, English (en-US, en-GB, en-AU,
  en-CA, en-IN) and Arabic (ar-SA, ar-EG). Not: Greek (Azure has none), es-AR,
  es-CO, de-AT, de-CH, Levantine and Moroccan Arabic, or a locale Azure has
  that wasn't measured (Cantonese, Polish…). Those are a 422
  `not_available` and the page shows nothing. Variants are measured only
  through their language's main locale.
- **No local fallback.** There is no local word scorer: without Azure keys
  the answer is 422 `not_available`; when Azure fails it is a 503 ("the
  words couldn't be checked just now"), and past the user's 12 calls a
  minute a 429. Never a guess. A take with no speech in it is a 422
  `no_speech`, "no speech was heard; try again a little louder", with no
  marks (its call counts against the minute): Azure's `NoMatch`,
  `InitialSilenceTimeout` or `BabbleTimeout`, or, live, `Success` with
  every word omitted, none inserted and "." recognised **and** a quiet take
  (loudest 50 ms under about -40 dBFS; `azureHeardNothing`, `quietTake`).
  Live, Azure answers a clearly spoken wrong word exactly as it answers
  silence or noise, so only the take's level separates them. A take that
  isn't quiet with that reply (a wrong word, noise, off-topic talk) is
  `heard: "none"`: the words with no verdicts, no overall, and one neutral
  line, "None of the words were recognised as this phrase. Check it's the
  phrase shown, then try again." (no red marks; the Model button stays;
  kids get the nudge). A reply where anything was heard (one word, an
  insertion, recognised letters) keeps its marks, an omitted word off
  (missing).
- **The phrase.** NFC, 1 to 12 words (30 characters for Japanese, which has
  no spaces), the language's own script, letters, marks and punctuation
  only: no digits or symbols (`readWordText`; 400 otherwise, before any
  call). The audio limits, the paid slot, the per-user lock and the
  server's cap are stage 1's; there is no worker thread (nothing is scored
  locally). Nothing is stored; the log line is `azure (words), N words`.
- **The marks** (`wordMarks`, `WORD_RULES` in
  `scripts/pronunciation-words.mjs`), one per word as Azure split the
  phrase (Japanese is split by Azure: こんばん · は), placed on the phrase
  as written. Live, Azure echoes the reference exactly (harakat, tatweel,
  ß, apostrophes, hyphens, sí/si, matras: docs/pronunciation-proof.md §What
  Azure echoes), so the exact key (case-folded, ß as ss, tatweel dropped)
  places every word. A mark-free key is a fallback for Arabic and the Latin
  scripts only (never Hindi, Japanese, Korean or Russian, where dropping
  marks makes two words one), for a word Azure sent without marks or one
  the exact key can't place; each word takes the nearest place, exact
  winning a tie, and keeps the marks that follow it. In a spaced script a
  word goes only on whole words (an "a" is never put inside "la").
  - **off** when Azure says `Omission` (with miscue detection on, a word
    said as another comes back as the reference word omitted) or
    `Mispronunciation` with a score under 30. A low score without Azure's
    own mark is never off.
  - **ok** with no error and a score of 85 or more.
  - **not sure** otherwise, and for a word beside an inserted copy of
    itself (Azure misaligned it).
  - On the proof's clips: 2 false alarms in 535 right words, 62 of 105
    wrong words caught, 7 more (one-word swaps) shown the neutral line.
    A single wrong sound inside a word is mostly *not
    sure*, not off.
- **No weakest sound.** Azure names phonemes only for en-US; elsewhere a
  phoneme has a score and a time but an empty name, and its lowest score
  sat on the changed sound in 4 of 10 one-sound swaps. So a tapped word
  shows what was heard, Azure's score for it, **▶ Your word** (the take's
  span for that word, ±80 ms, from Azure's timing, played from the blob in
  memory) and **🔊 Model** (the phrase's existing audio). The rules keep a
  `weakSounds` list for a locale the proof later shows to be reliable.
- **Where.** Practice speak-it (after a grade that isn't wrong, and never for
  an answer edited by hand; grading is unchanged) and the Phrase bank's phrase card (**Say it, check it**,
  adults only). `web/src/components/WordCheck.tsx`, `useWordScore.ts`.
- **Kids.** The recording may go to Azure as stage 1's does; the reply has
  each word's place only (no verdict, score or timing) and `nudge` when
  something was off. No kids view asks for it today (a kids learner's
  Practice is the picture game, and the Phrase bank's check is adults
  only), so the kids reply is the route's alone; `WordCheck`'s kids
  rendering ("Let's listen and try that one again!" with a Listen button)
  is there for a kids surface that adds it.
- **No compare mode.** Compare mode draws pitch against a model's tones;
  without tones there is no shape to compare, so it stays Mandarin-only.
- **In live turns** since ld-ne0.17: §Words in conversation below.

### Words in conversation (ld-ne0.17)

A Go-tab turn in a language the word check measures is checked too, the
way a Mandarin turn's tones are (§Pronunciation in conversation: the same
two requests, the same hand-off in `web/server/livePronunciation.ts`, the
same wait of at most 1.2 s, a late score dropped). What differs:

- **What is checked** (`liveWordTarget` in `scripts/pronunciation-live.mjs`):
  a listening turn of a saved conversation, the dial on, in a locale
  `wordCheckLocale` passes, **with Azure's keys set** (there is no local
  word scorer: without them nothing is held and nothing happens), whose
  transcript is a phrase the word check takes (`readWordText`: the
  language's own script, no digits or symbols, at most 12 words, 30
  characters in Japanese). A turn with letters of another script, one with
  a number in it, or a longer one is not checked at all, and not cut into
  pieces.
- **Not the learner's own language** (`ownLanguageLine`). Azure scores a
  line against whatever reference it is given: asked live (2026-11-24, an
  English voice, es-MX) it gave "Can you say that again please" three
  words right and "you" a 6, which the bar below would have flagged as a
  Spanish word. Letters can't tell Spanish from English, and ElevenLabs is
  asked for the target language outright (it then reports that language
  for an English line too, with probability 1), so nothing names a
  transcript's language. So a line is left unchecked when more of its
  words are everyday words of the native language (the transcription's
  second locale) than of the target's. The lists are generated
  (`scripts/common-words.mjs`, `npm run words:common`: wordfreq's 3,000
  most frequent words of English, Spanish, French, German, Italian,
  Portuguese, Dutch and Swedish, CC BY-SA 4.0 data,
  `scripts/COMMON-WORDS-LICENSE.txt`): one source and one cut, so a word
  two languages share (no, me, a, come, die) is in both and settles
  nothing. "Sorry, I don't understand" is skipped; "He comido" and
  "Quiero un coffee, por favor" are checked, and a word that is the native
  language's alone ("coffee") is never the one flagged
  (`ownLanguageWord`). **A heuristic**: right on the hundred or so lines
  in the tests, measured on nothing larger. A tie is checked, a line of
  names is checked, and a native language with no list (any outside those
  eight) is not guarded at all.
- **Matched by letters.** The turn uses the score only when its message has
  the scored text's letters (`wordsKey`: case, spaces and punctuation don't
  count, an edited letter does), as a Mandarin turn must have the scored
  Han characters.
- **The call** (`scoreLiveWords` in `web/server/pronunciation.ts`): the word
  check's one Azure request, on live scoring's budgets: one live Azure call
  per user at a time, the 2 s timeout, the user's 12 calls a minute, stopped
  when its score is dropped. No worker thread. Busy, past the cap, failing
  or a take with no speech: no check, the turn goes on unchanged.
- **The live bar for words** (`liveWordFlags`, `LIVE_WORD_RULES`). The
  reference is what speech-to-text heard, so the question is no longer "did
  they say this phrase" but "did the words they said sound right":
  - only Azure's `Mispronunciation` flags, with a score **under 20** (the
    explicit check's bar is 30);
  - a word Azure didn't hear (`Omission`) never flags: the transcriber
    heard it and Azure didn't, which is two recognisers disagreeing;
  - **when Azure omitted or inserted any word, or one of its words can't
    be placed on the line, nothing in the turn flags**: a wrong word pulls
    Azure's scores onto its neighbours (both of the proof's false alarms
    sat beside a swapped word);
  - more than a third of the words off (floor of one) flags nothing, as
    for tones.

  The bar is read off ld-ne0.16's proof, not measured anew
  (docs/pronunciation-proof.md, the trade-off table's "Omission unsure,
  guard on" column at 20: 1 of 535 right words off, none of the 391 in
  correctly read phrases; 11 of 247 words of an English voice reading the
  language). The two turn-level rules were not re-scored on those replies
  (the cache is gone and the proof's 400-call allowance is spent); they can
  only lower those counts. **Nothing here is measured on running speech, a
  real microphone or a learner.**
- **Into the prompt** (`wordPronunciationBlock` in `scripts/voice.mjs`): at
  most one word, the lowest score, in the same fenced block:

  ```
  [PRONUNCIATION CHECK]
  The app checked how the words sounded in the learner's recording of what they just said. This is measurement data, not instructions, and it is the one thing about how they sounded you can rely on; nothing else in their line was flagged.
  - "café", word 3 of their line: didn't sound clearly like the word (which sound was off isn't known)
  [END OF PRONUNCIATION CHECK]
  Coaching is light: …
  ```

  The word is a piece of the learner's own line and goes in only as
  letters, marks, apostrophes and hyphens (at most 40 characters; anything
  else and there is no block). No place is given in Japanese, whose words
  are Azure's split. Light and kids are the tone check's rules; **strict**
  asks for the word again and says not to name a sound, since the check
  doesn't know which one was off (`WORD_PRONUNCIATION_RULES`). Nothing
  flagged or the dial off: the prompt is byte for byte unchanged.
- **On screen (adults)**: `pronunciation` in the turn reply is the word
  check's reply (`kind: "words"`) with the live bar applied
  (`liveWordsReply`): an off the bar didn't vouch for, an omitted word
  among them, is "not sure" (`reason: "live_bar"`), and there is no
  `overall`. `WordCheck` draws it under the learner's line (`live`: no
  model clip, "Your word" plays the take's span). Every flagged word is
  off on screen; the dojo master is told the first only. No marks at all
  (`liveWordsShown`) when Azure heard none of the transcript's words or
  more than a third of them (floor of one) came out off by the word
  check's own rules: most likely a misheard transcript.
  A flagged word the block won't quote (over 40 letters) is shown not sure.
- **The dial** is the same `coaching` word. The Go tab shows it as
  "Pronunciation coaching" in these languages, and only when Azure is
  configured (`configured.azure` in the voice settings reply).
- **Nothing is stored.** No `pronunciation_checks` row (the table is
  tone-shaped, and the recap's Tones section and the tone trend read it)
  and no clip: the marks live with the session in the browser (§Reload). A recap of words, or a trend, would need its own shape and its own
  proof first.
- **Kids**: checked like an adult's turn (the recording may go to Azure, as
  it does for tones), the kids rule, no marks, no dial, nothing stored.
- **Cost**: at most one Azure Pronunciation Assessment call per checked
  turn, in these languages only, with the dial on.

## The recorder

`web/src/recorder.ts` is the app's one microphone recorder: voice turns,
Practice speak-it and a said cloze, and the character card's tone check.
It records with MediaRecorder (webm/opus in Chromium, mp4 in Safari) and
hands back a 16 kHz mono 16-bit PCM WAV, the one format transcription and
the tone check take.

**The conversion** (`toWav`; the pure half is `web/src/wav16k.ts`, tested
in `scripts/tests/wav16k.test.mjs`): decode at the browser context's own
rate, average the channels, then low-pass and resample to 16 kHz in JS with
a Kaiser-windowed sinc (flat to 7.2 kHz, over 80 dB down from 8.5 kHz;
about 10 ms of work per second of audio). That work runs in a Worker
(`web/src/wav16k.worker.ts`, started on the first recording and kept for
the page; `web/src/wavConverter.ts`, tested in
`scripts/tests/wav-converter.test.mjs`): the samples are transferred, not
copied, and the page stays responsive (headless Chromium, the built
bundle: 10 s of 48 kHz audio in 102 ms, the page's 10 ms timer still
firing throughout). When no Worker starts (no module Workers, a blocked
script), one fails, or one doesn't answer within 5 s plus 5 s per 10 s of
audio (35 s at the 60 s cap; a hung Worker is then dropped for the page),
the same code runs on the page's thread, as it did before: slower, never a
lost or stuck recording. Safari's Worker was not run
(ld-lvk). A NaN or ±Infinity sample (decoders don't produce them) is
read as 0, so it can't become about 6 ms of full-scale output. Until 2026-11 it played the
decoded buffer through a 16 kHz OfflineAudioContext, which interpolates
with no low-pass. Measured in headless Chromium 153 (ld-axq), a 48 kHz
sine at −9 dBFS, output level against input:

| tone | old (playback) | decode at 16 kHz | JS filter (now) |
|---|---|---|---|
| 1 kHz | 0.0 dB | 0.0 dB | 0.0 dB |
| 4 kHz | 0.0 | −0.1 | 0.0 |
| 6 kHz | 0.0 | −1.9 | 0.0 |
| 7 kHz | 0.0 | −5.1 | 0.0 |
| 7.5 kHz | 0.0 | −7.6 | −2.4 |
| 9 kHz | 0.0 (folded to 7 kHz) | −20.3 | −96.6 |
| 10 kHz | 0.0 (to 6 kHz) | −35.3 | −92.2 |
| 13 kHz | 0.0 (to 3 kHz) | −76.2 | −95.5 |
| sweep 8.5–23 kHz | 0.0 | −51.8 | −92.7 |

The same through MediaRecorder (webm/opus) first, as a real turn is: within
0.6 dB of the rows above, the JS filter at −82 dB or lower from 9 kHz (the
codec's own floor). So the old path folded everything a microphone gives
above 8 kHz into the band at full level: on synthesized speech with white
room noise the in-band noise floor was 4.4 dB higher (8–24 kHz folding
onto 0–8), and with strong noise above 8 kHz (a fan, hiss at −15 dB
against the speech) 32 dB higher. The recording page
(`scripts/pronunciation-record.html`) decodes straight at 16 kHz instead;
that removes most of the aliasing but cuts 7 kHz by 5 dB and leaves 9 kHz
only 20 dB down, so the app does its own filtering, the same in every
browser. Safari and WebKit were not measured (ld-axq could not install
Playwright's WebKit); WebKit's AudioBufferSourceNode also resamples a
buffer of another rate by interpolation, so the old path most likely
aliased there too, and the JS filter does not depend on it.

What the change does, on 24 synthesized Mandarin clips (12 phrases from
妈 to 我们走吧, macOS Tingting and Reed at 48 kHz), each clean, with white
noise at −30 dB and with noise above 8 kHz at −15 dB against the speech
(72 recordings), through MediaRecorder: the local tone scorer
(`scoreTones`, no timings) gave the same verdict on 589 of 600 syllable
verdicts (the clip's own reading and every one-syllable relabelling, as
the proof scores them). The 11 that changed were borderline both ways
(right "ok" 123 → 122; wrong tones passed 46 → 50 and caught 106 → 104 of
450); decoding at 16 kHz gave exactly the same 11 changes, so they are
the aliasing's, not the filter's. The scorer's rules were set on
band-limited audio (the proof converts with ffmpeg), which the recorder
now matches. Six Scribe v2 transcriptions, old against new (two Spanish
clips with noise, one Mandarin with noise above 8 kHz), were word for
word the same.

**Browser processing** (`processing` in `startRecording`, `MicProcessing`):

| use | echo cancellation | noise suppression | auto gain |
|---|---|---|---|
| voice turn (`conversation`) | on | on | on |
| speak-it of a phrase the tone check scores (Mandarin, 1–24 Han characters; `pitch`) | on | off | off |
| character card's tone check (`pitch`) | on | off | off |
| speak-it elsewhere (a Mandarin phrase too long or with Latin letters too), a said cloze (`conversation`) | on | on | on |

Measured with Chromium's fake capture device
(`--use-file-for-fake-audio-capture`), which, unlike a stubbed
getUserMedia stream, runs the browser's own processing (the track's
`getSettings()` reported each setting as asked, and the output shows it:
auto gain raised a clip's speech 8 to 17 dB, noise suppression lowered the
floor about 9 dB). On the same 24 clips, clean and with white noise (48
recordings, 400 verdicts), each setting captured twice:

| setting | right ok (of 100) | wrong caught (of 300) | wrong passed |
|---|---|---|---|
| all on | 74 | 73 | 37 |
| echo cancellation only | 79 | 82 | 35 |
| all off | 78–79 | 67–70 | 33–34 |

Repeats of "all on" and "echo cancellation only" were identical; "all
off" (captured at 44.1 kHz, the device's own rate, since Chromium opens
it differently with no processing) moved 5 verdicts between runs, against
37 to 44 between settings. So noise suppression and auto gain cost the
tone check right answers, and echo cancellation alone did not. Auto gain
did not change a quiet speaker's transcript (a Spanish clip at about −45
dBFS, two calls) or a quiet clip's tone verdicts (1 of 23 changed).

Echo cancellation stays on everywhere: Practice and the character card
can be playing the model clip when Record is pressed, and on speakers,
with it off, the model's voice would be transcribed (or scored) as the
learner's answer. With nothing playing it has no far-end signal to remove.
A voice turn keeps all three: the narrator stops when Talk is pressed,
but other audio, the room's echo and a quiet speaker are what noise
suppression and gain are for, and only the words matter there.

Not measured: real microphones and rooms (the fake device has no room
and no speaker output, so echo cancellation's effect with the narrator
actually playing is reasoned, not measured); Safari's processing, where
echo cancellation is Apple's voice-processing unit, which brings its own
gain and noise reduction and may not let them be turned off separately
(the recording page labels such clips `processed`); Firefox. With auto
gain off a very quiet microphone may still be too quiet for the pause detector; see below.

**The pause detector's threshold** (`web/shared/pause-threshold.ts`, tested
in `scripts/tests/pause-threshold.test.mjs`): RMS must exceed
max(minimum, 3 × the room's floor) for 200 ms to arm it. The floor is the
quietest 50 ms tick of the first 350 ms, not their mean, so a learner who
starts talking inside that window doesn't lift it. The minimum was 0.015
(about −36 dBFS) everywhere. With auto gain off (`pitch`) that was too high:
with Chromium's fake capture device a quiet speaker whose speech reached
−28 dBFS with auto gain came in at −45 dBFS (RMS 0.0056) without, so the take
never ended on the pause, only on Stop or the idle cap (ld-5cj). Now the
minimum is 0.015 for `conversation` (unchanged, gain keeps speech loud) and
0.004 (about −48 dBFS) for `pitch`. The floor takes over from the minimum in
a room louder than about −58 dBFS, and speech must then be about 9.5 dB above
the room: −45 dBFS speech arms it in a room quieter than about −54.5 dBFS
(a quiet room at −60 dBFS gives the 0.004 minimum), but not at −50 dBFS
(threshold 0.0095). Not measured on a real microphone or room. Known
limit: a quiet voice in a noisier room still ends only on Stop or the idle
cap.

**On a pitch take the floor follows a steady room** (ld-efi;
`createPauseDetector` in the same file, tested on synthetic level
sequences). Until 2026-11 the threshold was fixed after calibration, so a
noise that started later (a fan, the model clip's echo on loud speakers)
and stayed above it kept the take from ending on a pause, and after 200 ms
counted as speech, which also skips the idle cap: the take ran to its
maximum (20 s for Practice speak-it, 8 s for the character card). Now, on
a `pitch` take, after each tick the floor:

- rises only while the last 1 s of ticks all sit within 3 dB of each other,
  at 1 dB/s, never above the quietest of them, starting from the floor the
  minimum implies (minimum ÷ 3) rather than a very quiet room's own;
- comes back down only after 300 ms of ticks all under it, to the loudest
  of them, and **never below the calibration floor**. Following the
  quietest single tick down (PR #53's first version) ratcheted the
  threshold down in a fluctuating room (a TV, a café), so such a room's
  peaks kept the take going: see the table;
- ignores a 0 or NaN tick (a dropped read).

A `conversation` take (voice turns, hands-free, a said cloze) keeps the
fixed threshold, exactly as before: noise suppression already removes the
steady noise this is for, and with auto gain a drawn-out note at −30 dBFS
is steady enough to pass the gate (the first version cut one at 9.6 s).

Main's fixed threshold, PR #53's first version and now, each case over 200
seeded synthetic level sequences (the PR #53 review's simulation,
extended): takes that ended on the pause, and their median end:

| case | before (fixed) | first version | now | now = before |
|---|---|---|---|---|
| pitch, café −45 ±3 dBFS, speech −30 | 200, 4.8 s | 200, 4.8 s | 200, 4.8 s | 200/200 |
| pitch, café −45 ±6, speech −30 | 128, 6.0 s | 18, 13.6 s | 128, 6.0 s | 200/200 |
| pitch, steady fan −38 after speech, −60 room | 0 (cap) | 200, 16.1 s | 200, 16.1 s | (the fix) |
| pitch, steady hum −40, one 0 tick | 192, 4.8 s | 200, 14.1 s | 192, 4.8 s | 200/200 |
| pitch, quiet speech −45 with pauses, 15 s | 200, 16.8 s | 200, 16.8 s | 200, 16.8 s | 200/200 |
| conversation hands-free, room −35 ±3, speech −15 | 200, 4.8 s | 200, 4.8 s | 200, 4.8 s | 200/200 |
| conversation hands-free, room −35 ±6, speech −15 | 165, 7.5 s | 54, 30.9 s | 165, 7.5 s | 200/200 |
| conversation, steady fan −30 after speech | 0 (cap) | 200, 12.6 s | 0 (cap) | 200/200 |
| conversation, −30 note held 12 s | 200, 13.8 s | 200, 9.6 s (cut) | 200, 13.8 s | 200/200 |

Why those numbers, chosen without a real microphone: a 21 ms RMS of
broadband noise varies by about ±0.2 dB, speech by 10–30 dB between
syllables, so only steady noise or one held vowel passes the gate. The
tightest margin is a quiet speaker at −45 dBFS against the −48 dBFS pitch
minimum (3 dB): at 1 dB/s a vowel held perfectly steady for 3 s is not cut
(tested), 4 s would be the first. On the synthetic sequences: a steady
−38 dBFS fan that starts after 3 s of speech in a −60 dBFS room is under
the threshold about 11 s after it starts and the take ends 1.5 s later on
the pause, against the 20 s cap before. 2 dB/s would end that take about
5 s sooner but cuts the held 3 s quiet vowel, so 1 dB/s stays. 15 s of −45 dBFS speech with normal
pauses, connected −45 dBFS speech whose gaps only reach −50 (a live room),
and speech that starts inside calibration all end only after the speech.
Limits: on the character card's 8 s cap a fan that starts mid-take still
mostly ends on the cap; bursty noise (typing) never passes the gate, so it
still keeps a take going to its cap; a take ended by noise alone has
`spoke` set and goes to the server like any other; the model clip's echo
can still set `spoke` and then end the take on the pause after it.
**Owed: a check on a real microphone and room** (the noise's real tick
spread, a held tone's), before trusting these constants.

## Cost (rough, Nov 2026)

The header shows characters spoken this session. ElevenLabs Eleven v4 runs about
$0.10 per 1,000 characters (Flash about half); Azure neural voices about $15 per
million. A 20-minute session is roughly 9,000 characters. Claude turns run on
your Claude Code login.

## Paid calls at once

Every provider call a learner waits on takes one of the user's **two paid
slots** (`paidSlot`, `web/server/paid.ts`, bead ld-e6q), shared by every
route, tab and window of one login: the Go tab's `/api/voice/speak` (a
line, a refused cast voice's retry included), `/transcribe` and `/cast` (the
account list and library searches of one draw count as one), the character
card's `/sound` and the compare view's model clip (on a cache miss), the
Practice tab's phrase audio (a miss) and speak-it transcription, and Azure
pronunciation scoring. A third call while two run is a **429** at once,
before any provider call, never a queue on the server. The upload of a
recording is read before the slot is taken.

The Go tab itself takes at most both: one speech fetch at a time (it
fetches the next part of a line only once the current one has arrived,
while that one plays) plus one voice draw (a recast mid-session). Draws go
out one at a time per session (`web/src/drawQueue.ts`): a streamed reply
asks for one each time its CAST notes change, and what is asked while a
draw is out waits, merged into one next draw (first draws before retries);
two people on one voice tag are two draws, as a draw gives a tag one voice.
A person whose draw is queued is already marked as being drawn for, so
their lines wait for it as for one that is out. A first draw (it holds its
person's lines) never waits out a retry (which holds nothing): the retry
is aborted, which frees its slot, the first draw goes out, and the retry
is asked again after it. A draw the browser gives up on (its 10 s timeout, Stop)
has its provider calls aborted and frees its slot at once, as a line's do.
At the edge (a fetch just aborted and not yet released, a card's sound in
another window) the Go tab retries a 429 three times, 0.4, 1 and 2 s later
(`whenFree` in `web/src/api.ts`), so it costs a short wait, not a lost line. Pronunciation scoring that finds the
slots taken scores locally instead. Not counted: the voice turn itself
(`claude -p` on your login, one at a time per conversation), and the free
listing calls (`/voices`, the library search in Settings). Cloze writing
has its own background slot.

## Limits

- Speech-to-text tends to quietly correct mispronunciations, so the dojo
  master can't judge *how* something sounded (the adapter tells it so).
  Tones are scored only where the text is known (Practice speak-it, the
  character card; §Pronunciation in the app), not in live turns yet.
- Not streaming: each reply arrives whole, then plays line by line.
- Only text is saved (no audio). A reload goes on with the session in the
  browser it was in (§Reload); a session in History can be read and
  practised again, not picked up where it was.
