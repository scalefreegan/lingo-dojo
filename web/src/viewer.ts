import { createContext } from "react";
import type { ContentFileKind } from "./types";

/** Whether the logged-in user is an admin, for the few controls deep in the
 *  tree that only an admin may use (adding a Voice Library voice to the
 *  owner's ElevenLabs account). App provides it. The server refuses those
 *  routes to anyone else (403); hiding the control is the courtesy, not the
 *  guard. */
export const IsAdmin = createContext(false);

/** Open the library editor on a unit or scenario of the library the page
 *  shows (App's FileEditor). null for anyone but an admin, so a list shows
 *  its Edit action only when this is set. The server refuses the routes to
 *  anyone else (403). */
export const EditFile = createContext<((kind: ContentFileKind, id: string) => void) | null>(null);
