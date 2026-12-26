import { invoke, isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, Music, Play, Repeat, SkipBack, SkipForward, Square, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Song } from "../lib/backend";
import { cn } from "../lib/utils";
import { IconButton, Panel } from "./ui";

const FOLDER_KEY = "music_folder_path";

/** Lives outside the panel, so music goes on when the panel is closed. */
export function useMusic(onError: (message: string) => void) {
  const [folder, setFolder] = useState<string | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [repeat, setRepeat] = useState(false);

  const load = useCallback(async (path: string) => {
    const found = await invoke<Song[]>("list_songs", { folder: path });
    setSongs(found);
    setIndex(0);
    setFolder(path);
    localStorage.setItem(FOLDER_KEY, path);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(FOLDER_KEY);
    // The folder may be on a disk that isn't connected; ask again next time.
    if (saved && isTauri()) load(saved).catch(() => {});
  }, [load]);

  const play = useCallback(
    async (at: number) => {
      if (!songs[at]) return;
      setIndex(at);
      try {
        await invoke("play_audio", { path: songs[at].path });
        setPlaying(true);
      } catch (error) {
        setPlaying(false);
        onError(String(error));
      }
    },
    [songs, onError],
  );

  const stop = useCallback(async () => {
    setPlaying(false);
    await invoke("stop_audio").catch(console.error);
  }, []);

  // The system's player doesn't tell us when a song ends, so ask.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(async () => {
      if (await invoke<boolean>("is_audio_playing").catch(() => true)) return;
      clearInterval(timer);
      const next = (index + 1) % songs.length;
      if (next !== 0 || repeat) void play(next);
      else setPlaying(false);
    }, 1000);
    return () => clearInterval(timer);
  }, [playing, index, songs, repeat, play]);

  const choose = async () => {
    if (!isTauri()) return onError("Music plays in the desktop app");
    try {
      const picked = await open({ directory: true, title: "Choose a music folder" });
      if (!picked) return;
      await stop();
      await load(picked);
    } catch (error) {
      onError(`Couldn't open that folder: ${error}`);
    }
  };

  /** Moves through the list, staying silent if nothing is playing. */
  const skip = (step: number) => {
    const next = (index + step + songs.length) % songs.length;
    if (playing) void play(next);
    else setIndex(next);
  };

  return { folder, songs, index, playing, repeat, choose, play, stop, skip, toggleRepeat: () => setRepeat(!repeat) };
}

export default function MusicPlayer({ music, onClose }: { music: ReturnType<typeof useMusic>; onClose: () => void }) {
  const { folder, songs, index, playing } = music;
  return (
    <Panel label="Music" side="right" onClose={onClose} className="bottom-auto max-h-[70vh]">
      <header className="flex items-center gap-0.5 px-3 pt-3 pb-1">
        <h2 className="flex-1 truncate pl-1.5 text-base font-semibold">{folder?.split(/[\\/]/).pop() || "Music"}</h2>
        {folder && <IconButton label="Choose another folder" icon={FolderOpen} onClick={music.choose} />}
        <IconButton label="Close (music keeps playing)" icon={X} onClick={onClose} />
      </header>
      {songs.length === 0 ? (
        <div className="px-6 pt-4 pb-7 text-center">
          <Music className="mx-auto mb-3 text-muted" />
          <p className="mb-4 text-muted">{folder ? "No music in this folder" : "Play music from a folder while you write"}</p>
          <button type="button" onClick={music.choose} className="rounded-lg bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-90">
            Choose a folder
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1 px-3 py-2">
            <IconButton label="Previous" icon={SkipBack} onClick={() => music.skip(-1)} />
            <button
              type="button"
              aria-label={playing ? "Stop" : "Play"}
              onClick={() => void (playing ? music.stop() : music.play(index))}
              className="rounded-full bg-accent p-2 text-on-accent hover:opacity-90"
            >
              {playing ? <Square size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
            </button>
            <IconButton label="Next" icon={SkipForward} onClick={() => music.skip(1)} />
            <span className="min-w-0 flex-1 truncate px-1.5">{songs[index].name}</span>
            <IconButton label="Repeat all" icon={Repeat} active={music.repeat} onClick={music.toggleRepeat} />
          </div>
          <ol className="min-h-0 overflow-y-auto border-t border-line p-2">
            {songs.map((song, i) => (
              <li key={song.path}>
                <button
                  type="button"
                  onClick={() => void music.play(i)}
                  className={cn("w-full truncate rounded-lg px-2.5 py-1.5 text-left hover:bg-hover", i === index && "font-medium text-accent")}
                >
                  {song.name}
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </Panel>
  );
}
