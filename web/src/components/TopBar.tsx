import { Mochi } from "./Mascots";
import type { AuthUser, ContentReply, LanguageInfo, LearnerInfo, Mode, ProfileRequest } from "../types";
import type { Draft } from "../draft";
import AccountMenu, { type MenuLink } from "./AccountMenu";
import type { Tab } from "./shared";

/* The top bar: the app's name, which leads Home (with a "Kids" tag when
 * that library is open), the three-step flow as tabs, Practice and Library
 * off to the side from `md` up (destinations, not steps), and the account
 * bubble at the far right. Everything else lives behind the bubble
 * (AccountMenu), in sections: the pages (Home, Progress, the picture
 * library, the sticker book, shared readings; Practice and Library too
 * below `md`), who is practising and in which language, the profile, the
 * library tools (New pack, Reload content, the content agent for an
 * admin), Appearance, and the login. One place to look, and a bar with
 * nothing in it but where to go. The three flow tabs scroll in their own
 * strip on a narrow phone rather than widening the page. For a kids learner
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
  onSwitchLearner,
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
  onSwitchLearner: (id: string) => void;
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
}) {
  const go = (t: Tab) => () => onTab(t);
  // The bubble's pages, in the order they are reached for; a page that
  // isn't this learner's (Progress for a kid, Sticker book for an adult)
  // has no entry.
  const pages: MenuLink[] = [
    { label: "Home", active: tab === "home", onSelect: go("home"), testId: "menu-home" },
    { label: "Practice", active: tab === "practice", onSelect: go("practice"), narrowOnly: true, testId: "menu-practice" },
    { label: "Library", active: tab === "library", onSelect: go("library"), narrowOnly: true, testId: "menu-library" },
    ...(mode === "kids"
      ? [{ label: "Sticker book", active: tab === "stickers", onSelect: go("stickers"), testId: "menu-stickers" }]
      : [
          { label: "Progress", active: tab === "progress", onSelect: go("progress"), testId: "menu-progress" },
          { label: "Picture library", active: tab === "pictures", onSelect: go("pictures"), testId: "menu-pictures" },
        ]),
    ...(user.isAdmin ? [{ label: "Shared readings", active: tab === "readings", onSelect: go("readings"), testId: "menu-readings" }] : []),
  ];
  const tools: MenuLink[] = [
    { label: "New pack", onSelect: onNewPack, disabled: !ready, testId: "menu-new-pack" },
    { label: reloading ? "Reloading…" : "Reload content", onSelect: onReload, disabled: reloading, testId: "menu-reload" },
    ...(onAgent ? [{ label: "Content agent", onSelect: onAgent, testId: "menu-agent" }] : []),
  ];
  return (
    // On a phone everything is a little tighter, so the Kids tag still
    // leaves room for all three tabs (Go was pushed out of sight).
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
          aria-current={tab === "home" ? "page" : undefined}
          title="Home"
          onClick={() => onTab("home")}
          data-testid="home-link"
        >
          <Mochi size={30} />
          {/* Kids mode's tag takes the room the name needs below lg, where
              the bar would otherwise clip Go. */}
          <span className={mode === "kids" ? "sr-only lg:not-sr-only" : "sr-only sm:not-sr-only"}>Lingo Dojo</span>
          {mode === "kids" && (
            <span className="rounded-full bg-accent-soft px-1 py-0.5 text-[10px] font-medium leading-none text-accent sm:px-1.5 sm:text-[11px]" data-testid="mode-tag">
              Kids
            </span>
          )}
          <span className="sr-only">, home</span>
        </button>
      </h1>
      {/* min-w-0 + overflow-x-auto: on a phone narrower than the three tabs
          the strip scrolls sideways by itself instead of widening the page. */}
      <nav className="flex min-w-0 items-center gap-0.5 overflow-x-auto overflow-y-hidden rounded-full bg-raised p-1 [scrollbar-width:none]" aria-label="Sections">
        <TabButton label="Scene" active={tab === "scene"} onClick={() => onTab("scene")} />
        <TabButton label="Customize" active={tab === "customize"} onClick={() => onTab("customize")} />
        <TabButton label="Go" active={tab === "go"} onClick={() => onTab("go")} />
      </nav>
      <div className="ml-auto flex h-full shrink-0 items-center gap-1">
        <TabButton label="Practice" active={tab === "practice"} onClick={() => onTab("practice")} className="hidden md:flex" />
        <TabButton label="Library" active={tab === "library"} onClick={() => onTab("library")} className="hidden md:flex" />
        <AccountMenu mode={mode} user={user} learner={learner} language={language} learners={learners} content={content} draft={draft} onSwitchLearner={onSwitchLearner}
          onSwitchLanguage={onSwitchLanguage} onLanguagesChanged={onLanguagesChanged} onManageLearners={onManageLearners} onLogout={onLogout} onChange={onChange}
          onSaveDefaults={onSaveDefaults} onSaveLanguageNotes={onSaveLanguageNotes} onSaveLevel={onSaveLevel} packLevel={packLevel} pages={pages} tools={tools} />
      </div>
    </header>
  );
}

function TabButton({ label, active, onClick, className = "" }: { label: string; active: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`flex shrink-0 items-center rounded-full px-2.5 py-1 font-[family-name:var(--font-display)] text-sm font-medium transition-colors sm:px-3.5 ${
        active ? "bg-panel text-accent shadow-[0_1px_2px_rgb(26_28_58/0.12)]" : "text-fg-3 hover:text-fg"
      } ${className}`}
    >
      {label}
    </button>
  );
}
