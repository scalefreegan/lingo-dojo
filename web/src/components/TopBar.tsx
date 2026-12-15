import { Mochi } from "./Mascots";
import type { AuthUser, ContentReply, LanguageInfo, LearnerInfo, Mode, ProfileRequest } from "../types";
import type { Draft } from "../draft";
import AccountMenu, { type MenuLink } from "./AccountMenu";
import FeedbackButton from "./FeedbackButton";
import type { Tab } from "./shared";

/* The top bar: the app's name, which leads Home (with a "Kids" tag when
 * that library is open), Scene, Practice and Library, and the account bubble
 * at the far right. Scene (ld-00y) opens Home with this scene's setup (the
 * scene picker and Customize are Home's panels, ld-8fh); Go is reached by
 * Start. While a scene is going, a Back to the scene pill takes Scene's
 * place. Everything else lives behind the bubble
 * (AccountMenu), in sections: the pages (Home, Progress, the picture
 * library, the sticker book, shared readings), who is practising (Switch learner) and in which language, the profile, the
 * library tools (New pack, Reload content, the content agent for an
 * admin), Appearance, and the login. One place to look, and a bar with
 * nothing in it but where to go. For a kids learner
 * Practice is the word game only (docs/DATA.md §Kids word game). */
export default function TopBar({
  tab,
  onTab,
  onNewPack,
  onReload,
  reloading,
  ready,
  mode,
  user,
  learner,
  language,
  learners,
  onSwitchLanguage,
  onLanguagesChanged,
  onManageLearners,
  onLogout,
  content,
  draft,
  onChange,
  onSaveDefaults,
  onSaveLanguageNotes,
  onSaveLevel,
  packLevel,
  onAgent,
  sceneLive = false,
  onSceneSetup,
  sceneSetupOpen = false,
  onVoiceSettings,
}: {
  tab: Tab;
  onTab: (t: Tab) => void;
  onNewPack: () => void;
  onReload: () => void;
  reloading: boolean;
  ready: boolean;
  mode: Mode;
  user: AuthUser;
  learner: LearnerInfo;
  language: LanguageInfo;
  learners: LearnerInfo[];
  onSwitchLanguage: (id: string) => void;
  onLanguagesChanged: () => Promise<void> | void;
  onManageLearners: () => void;
  onLogout: () => void;
  /** Null until the first load; the account menu's languages and profile come with them. */
  content: ContentReply | null;
  draft: Draft | null;
  onChange: (d: Draft) => void;
  onSaveDefaults: (values: ProfileRequest) => Promise<string | null>;
  onSaveLanguageNotes: (values: { goals: string; notes: string }) => Promise<string | null>;
  /** The language menu's level, saved to the active language. */
  onSaveLevel: (level: string) => Promise<string | null>;
  /** The loaded pack's own level, when it sets one (it overrides the language's). */
  packLevel: string | null;
  /** Opens the content agent's panel; absent for anyone but an admin. */
  onAgent?: () => void;
  /** A scene is going on Go: anywhere else the bar offers the way back. */
  sceneLive?: boolean;
  /** The Scene link: Home with this scene's setup (or the picker) open. */
  onSceneSetup: () => void;
  /** Home is showing a scene panel: the Scene link is the current page. */
  sceneSetupOpen?: boolean;
  /** Go with its voice settings open: the voices, speech-to-text and the
   *  provider, reachable with no scene picked (PR #111 review). */
  onVoiceSettings: () => void;
}) {
  const go = (t: Tab) => () => onTab(t);
  // The bubble's pages, in the order they are reached for; a page that
  // isn't this learner's (Progress for a kid, Sticker book for an adult)
  // has no entry.
  const pages: MenuLink[] = [
    { label: "Home", active: tab === "home", onSelect: go("home"), testId: "menu-home" },
    ...(mode === "kids"
      ? [{ label: "Sticker book", active: tab === "stickers", onSelect: go("stickers"), testId: "menu-stickers" }]
      : [
          { label: "Progress", active: tab === "progress", onSelect: go("progress"), testId: "menu-progress" },
          { label: "Picture library", active: tab === "pictures", onSelect: go("pictures"), testId: "menu-pictures" },
        ]),
    ...(user.isAdmin
      ? [
          { label: "Shared readings", active: tab === "readings", onSelect: go("readings"), testId: "menu-readings" },
          { label: "Feedback", active: tab === "feedback", onSelect: go("feedback"), testId: "menu-feedback" },
          // The owner's alone (LINGO_USAGE_OWNER, ld-yep).
          ...(user.usageOwner ? [{ label: "Usage", active: tab === "usage", onSelect: go("usage"), testId: "menu-usage" }] : []),
        ]
      : []),
  ];
  const tools: MenuLink[] = [
    { label: "Voice settings", onSelect: onVoiceSettings, testId: "menu-voice" },
    { label: "New pack", onSelect: onNewPack, disabled: !ready, testId: "menu-new-pack" },
    { label: reloading ? "Reloading…" : "Reload content", onSelect: onReload, disabled: reloading, testId: "menu-reload" },
    ...(onAgent ? [{ label: "Content agent", onSelect: onAgent, testId: "menu-agent" }] : []),
  ];
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-1.5 border-b border-line px-3 sm:gap-2 sm:px-4">
      {/* The frosted background is a layer of its own, never the header's:
          a backdrop-filter makes its element the box that position:fixed
          descendants are placed in, which squeezed the menus' full-screen
          click-away catchers (and a phone's bottom sheets) into this 56px
          bar, so a click on the page didn't close a menu. Behind the bar's
          content (the sticky z-30 header is its stacking context). Solid
          where the browser can't blur, so page text never shows through.
          Keep filters off the header and any wrapper of its menus, or the
          trap comes back. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-panel backdrop-blur supports-[backdrop-filter]:bg-panel/90" />
      {/* The name is the way Home (ld-h47.3): the welcome screen isn't a
          step of the flow, so it has no pill among the tabs. */}
      <h1 className="shrink-0 text-lg font-semibold text-fg sm:mr-1">
        <button
          type="button"
          className="flex items-center gap-1 rounded-xl hover:opacity-80 sm:gap-1.5"
          aria-current={tab === "home" && !sceneSetupOpen ? "page" : undefined}
          title="Home"
          onClick={() => onTab("home")}
          data-testid="home-link"
        >
          <Mochi size={30} />
          {/* The name only where the bar has room for it beside Practice,
              Library, the bubble's name and, during a scene, Back to the
              scene (from md; lg for kids, whose tag takes room too). */}
          <span className={mode === "kids" ? "sr-only lg:not-sr-only" : "sr-only md:not-sr-only"}>Lingo Dojo</span>
          {mode === "kids" && (
            <span className="rounded-full bg-accent-soft px-1 py-0.5 text-[10px] font-medium leading-none text-accent sm:px-1.5 sm:text-[11px]" data-testid="mode-tag">
              Kids
            </span>
          )}
          <span className="sr-only">, home</span>
        </button>
      </h1>
      {/* The one thing the bar must offer while a scene is going and you
          looked away (Practice, the Library, a menu page): the way back.
          It replaces the strip that used to sit under the tabs. */}
      {/* One slot for the scene (ld-00y): the way back while one is going
          and you looked away, else Scene, its setup on Home. Sharing it
          keeps the bar from holding both (a phone's bar fits
          320px either way). */}
      {sceneLive && tab !== "go" && (
        <button
          type="button"
          onClick={() => onTab("go")}
          className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-2 py-1 font-[family-name:var(--font-display)] text-sm font-medium text-accent-ink hover:bg-accent-hover sm:px-3"
          aria-label="Back to the scene"
          data-testid="bar-back-to-scene"
        >
          <Mochi size={18} mood="talking" />
          {/* A phone's bar has room for the face alone (the label is the
              button's aria-label); a small tablet's for "Back". */}
          <span aria-hidden="true" className="hidden md:inline">
            Back to the scene
          </span>
          <span aria-hidden="true" className="hidden sm:inline md:hidden">
            Back
          </span>
        </button>
      )}
      <div className="ml-auto flex h-full shrink-0 items-center gap-1">
        {!sceneLive && <TabButton label="Scene" active={sceneSetupOpen} onClick={onSceneSetup} testId="bar-scene" />}
        <TabButton label="Practice" active={tab === "practice"} onClick={() => onTab("practice")} />
        <TabButton label="Library" active={tab === "library"} onClick={() => onTab("library")} />
        {mode !== "kids" && <FeedbackButton page={tab} mode={mode} language={language} newAccount={!!user.newAccount} />}
        <AccountMenu tab={tab} mode={mode} user={user} learner={learner} language={language} learners={learners} content={content} draft={draft}
          onSwitchLanguage={onSwitchLanguage} onLanguagesChanged={onLanguagesChanged} onManageLearners={onManageLearners} onLogout={onLogout} onChange={onChange}
          onSaveDefaults={onSaveDefaults} onSaveLanguageNotes={onSaveLanguageNotes} onSaveLevel={onSaveLevel} packLevel={packLevel} pages={pages} tools={tools} />
      </div>
    </header>
  );
}

function TabButton({ label, active, onClick, className = "", testId }: { label: string; active: boolean; onClick: () => void; className?: string; testId?: string }) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`flex shrink-0 items-center rounded-full px-1.5 py-1 font-[family-name:var(--font-display)] text-sm font-medium transition-colors sm:px-3.5 ${
        active ? "bg-panel text-accent shadow-[0_1px_2px_rgb(26_28_58/0.12)]" : "text-fg-3 hover:text-fg"
      } ${className}`}
    >
      {label}
    </button>
  );
}
