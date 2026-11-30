import { useEffect, useRef } from "react";
import { ApiError } from "../api";
import { wordAudio } from "../gameApi";
import type { Sticker } from "../stickerApi";

/** Plays a sticker's word (the word game's phrase audio, cached by the
 *  server), one clip per word kept while the page is open. A sticker whose
 *  word isn't of the page's language (`hear` false) plays nothing. */
export function useWordPlayer(): (s: Sticker) => void {
  const clips = useRef(new Map<string, HTMLAudioElement>());
  useEffect(() => {
    const held = clips.current;
    return () => {
      for (const a of held.values()) {
        a.pause();
        URL.revokeObjectURL(a.src);
      }
      held.clear();
    };
  }, []);
  return (s) => {
    if (!s.hear || !s.phraseId) return;
    const had = clips.current.get(s.phraseId);
    if (had) {
      had.currentTime = 0;
      void had.play().catch(() => {});
      return;
    }
    wordAudio(s.phraseId).then(
      (b) => {
        const a = new Audio(URL.createObjectURL(b));
        clips.current.set(s.phraseId!, a);
        void a.play().catch(() => {});
      },
      (e) => console.warn("stickers: a word couldn't be played:", e instanceof ApiError ? e.message : String(e)),
    );
  };
}
