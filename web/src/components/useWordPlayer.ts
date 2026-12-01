import { useEffect, useRef } from "react";
import { ApiError } from "../api";
import { wordAudio } from "../gameApi";
import type { Sticker } from "../stickerApi";

/** Plays a sticker's word (the word game's phrase audio, cached by the
 *  server), one clip per word kept while the page is open. A sticker whose
 *  word isn't of the page's language (`hear` false) plays nothing.
 *
 *  One word at a time: a tap stops whatever is playing. A word's clip is
 *  fetched once even when it is tapped again before it arrives (a quick
 *  double tap made two clips that played over each other, one never
 *  freed), and a clip that arrives after another word was tapped stays
 *  quiet. */
export function useWordPlayer(): (s: Sticker) => void {
  const clips = useRef(new Map<string, Promise<HTMLAudioElement | null>>());
  const playing = useRef<HTMLAudioElement | null>(null);
  // The word last tapped: only its clip may start.
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    const held = clips.current;
    return () => {
      wanted.current = null;
      for (const p of held.values())
        void p.then((a) => {
          if (!a) return;
          a.pause();
          URL.revokeObjectURL(a.src);
        });
      held.clear();
    };
  }, []);
  return (s) => {
    if (!s.hear || !s.phraseId) return;
    const id = s.phraseId;
    wanted.current = id;
    playing.current?.pause();
    let clip = clips.current.get(id);
    if (!clip) {
      clip = wordAudio(id).then(
        (b) => new Audio(URL.createObjectURL(b)),
        (e) => {
          console.warn("stickers: a word couldn't be played:", e instanceof ApiError ? e.message : String(e));
          // Not kept: the next tap tries again.
          clips.current.delete(id);
          return null;
        },
      );
      clips.current.set(id, clip);
    }
    void clip.then((a) => {
      if (!a || wanted.current !== id) return;
      playing.current?.pause();
      playing.current = a;
      a.currentTime = 0;
      void a.play().catch(() => {});
    });
  };
}
