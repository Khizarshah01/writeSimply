import { $isHeadingNode } from "@lexical/rich-text";
import { $getNodeByKey, $getRoot, $getSelection, $isElementNode, $isRangeSelection, type LexicalEditor } from "lexical";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

import CatCursor, { type CatHandle } from "./components/cat/CatCursor";
import type { CoatId } from "./components/cat/rig";
import { refocus } from "./components/editor/dom";
import Editor from "./components/editor/Editor";
import { $chosenText } from "./components/editor/focus";
import HistoryView from "./components/HistoryView";
import IntroAnimation from "./components/IntroAnimation";
import Library from "./components/Library";
import MusicPlayer, { useMusic } from "./components/MusicPlayer";
import Palette, { type Heading } from "./components/Palette";
import PictureView from "./components/PictureView";
import ReplayView from "./components/ReplayView";
import SettingsPanel from "./components/SettingsPanel";
import Shortcuts from "./components/Shortcuts";
import StatsView from "./components/StatsView";
import StatusBar from "./components/StatusBar";
import Toasts from "./components/Toasts";
import TopBar from "./components/TopBar";
import { useDocument, useSafeKeeping } from "./hooks/useDocument";
import { useFocusMode } from "./hooks/useFocusMode";
import { useLibrary } from "./hooks/useLibrary";
import { spreadFrom, usePreferences, useTheme } from "./hooks/usePreferences";
import { useQuiet } from "./hooks/useQuiet";
import { useSprint } from "./hooks/useSprint";
import { useToasts } from "./hooks/useToasts";
import { useWordCount } from "./hooks/useWordCount";
import { MAX_FONT_SIZE, MIN_FONT_SIZE, THEMES, WIDTHS, type ThemeId } from "./lib/appearance";
import type { Backend, WritingFile } from "./lib/backend";
import type { Command } from "./lib/commands";
import { isFullScreen, setFullScreen } from "./lib/desktop";
import { editorToHtml, fromMarkdown, stateToMarkdown, stateToText, usableContent } from "./lib/document";
import { pressed } from "./lib/keys";
import type { Style, Writing } from "./lib/session";
import { dayKey } from "./lib/stats";
import { baseName } from "./lib/tree";

type Overlay = "library" | "palette" | "settings" | "music" | "history" | "stats" | "shortcuts" | "picture" | "replay";

export default function App({ backend }: { backend: Backend }) {
  const [preferences, setPreferences] = usePreferences();
  const theme = useTheme(preferences.theme);
  const { toasts, show, dismiss } = useToasts();
  const { session, note, status, ready } = useDocument(backend, preferences, theme, show);
  const { words, log, onText, written, flush } = useWordCount(backend, note);
  useSafeKeeping(session, flush, show);
  const library = useLibrary(backend, session, note.name, status, show);
  const focus = useFocusMode(preferences.focusFills, written, show);
  const { quiet, onKeystroke, wake } = useQuiet();
  useEffect(wake, [wake, focus.focusing]);
  const music = useMusic(useCallback((message: string) => show("error", message), [show]));

  const [overlay, setOverlay] = useState<Overlay | null>(null);
  /** What the find bar starts with; null while it is closed. */
  const [finding, setFinding] = useState<string | null>(null);
  /** What the picture shows. */
  const [chosen, setChosen] = useState("");
  const editor = useRef<LexicalEditor | null>(null);
  const cat = useRef<CatHandle>(null);
  const door = useRef<{ x: number; y: number } | null>(null);

  // ---- writing -----------------------------------------------------------

  const onEdit = useCallback(
    (key: number, read: () => Writing) => {
      session.edit(key, read);
      onText(() => (editor.current ? stateToText(editor.current.getEditorState()) : ""));
      onKeystroke();
    },
    [session, onText, onKeystroke],
  );
  const onReady = useCallback((instance: LexicalEditor) => void (editor.current = instance), []);

  const sprintStart = useRef(0);
  const sprint = useSprint((minutes) => {
    const count = Math.max(0, written.current - sprintStart.current);
    show("success", `${minutes}-minute sprint done: ${count.toLocaleString()} ${count === 1 ? "word" : "words"}`);
    cat.current?.react("celebrate");
  });
  const toggleSprint = () => {
    sprintStart.current = written.current;
    sprint.toggle();
  };

  const today = log[dayKey(new Date())] ?? 0;
  const before = useRef(today);
  useEffect(() => {
    // Only a goal reached by writing, not one reached by loading or lowering it.
    const wrote = today - before.current;
    if (before.current > 0 && wrote > 0 && before.current < preferences.goal && today >= preferences.goal) cat.current?.react("celebrate");
    before.current = today;
  }, [today, preferences.goal]);

  // ---- actions -----------------------------------------------------------

  const setStyle = (style: Partial<Style>) => {
    session.setStyle(style);
    setPreferences(style);
  };

  const zoom = (change: number) => {
    const fontSize = change ? note.fontSize + change : 20;
    setStyle({ fontSize: Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, fontSize)) });
    if (change) cat.current?.react(change > 0 ? "larger" : "smaller");
  };

  /** Lets a cat in by the button that was pressed, or sends it away. */
  const setCat = (coat: CoatId | null, from?: HTMLElement) => {
    const { left, top, width } = from?.getBoundingClientRect() ?? { left: innerWidth / 2, top: innerHeight / 2, width: 0 };
    door.current = { x: left + width / 2, y: top };
    setPreferences(coat ? { cat: true, coat } : { cat: false });
  };

  const dareCat = () => {
    if (!cat.current?.dare()) show("info", "The cat sees no letter it can reach");
  };

  const setTheme = (id: ThemeId, from?: HTMLElement) => spreadFrom(from, () => setPreferences({ theme: id }));

  const openNote = useCallback(
    async (name: string, find?: string) => {
      if (await session.open(name)) setFinding(find ?? null);
    },
    [session],
  );

  const newNote = async () => {
    if (await session.create()) editor.current?.focus();
  };

  const save = async () => {
    const { note } = session.getState();
    if (note.name === null && !session.isDirty) return show("info", "Nothing to save yet");
    if (await session.save({ checkpoint: true })) {
      const { name } = session.getState().note;
      if (name) show("success", `Saved "${baseName(name)}"`);
      cat.current?.react("saved");
      void library.refresh();
    }
  };

  const exportAs = async (extension: "md" | "html" | "txt") => {
    if (!editor.current) return;
    const state = editor.current.getEditorState();
    const title = baseName(note.name ?? "untitled");
    const contents = {
      md: () => stateToMarkdown(state),
      html: () => editorToHtml(editor.current!, title),
      txt: () => stateToText(state),
    }[extension]();
    try {
      const path = await backend.exportFile(title, extension, contents);
      if (path) show("success", `Exported to ${path.split(/[\\/]/).pop()}`);
    } catch (error) {
      show("error", `Couldn't export: ${error}`);
    }
  };

  const showPicture = () => {
    const text = editor.current?.getEditorState().read(() => {
      const selection = $getSelection();
      return $isRangeSelection(selection) ? $chosenText(selection) : "";
    });
    const tidy = (text ?? "").replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
    if (!tidy) return show("info", "Write or select a sentence first");
    setChosen(tidy);
    setOverlay("picture");
  };

  /** Resolves to whether it was saved. */
  const saveFile = async (extension: "png" | "mp4", contents: Blob) => {
    try {
      const path = await backend.exportFile(baseName(note.name ?? "untitled"), extension, contents);
      if (path) show("success", `Saved ${path.split(/[\\/]/).pop()}`);
      return !!path;
    } catch (error) {
      show("error", `Couldn't save it: ${error}`);
      return false;
    }
  };

  const rememberWriting = () => {
    setPreferences({ replays: true });
    setOverlay(null);
    show("success", "From now on, your notes can be played back");
  };

  const formatMarkdown = async () => {
    if (!editor.current) return;
    await session.replace(fromMarkdown(stateToText(editor.current.getEditorState())));
  };

  const restoreVersion = async (version: WritingFile) => {
    setOverlay(null);
    const content = usableContent(version.content, version.text);
    if (await session.replace({ content, text: version.text })) {
      show("success", "Restored. What you had is kept as a version, too.");
    }
  };

  const toggleFullScreen = async () => setFullScreen(!(await isFullScreen()));

  const showHistory = async () => {
    if (!note.name) return show("info", "Save this note first, and its versions will be kept");
    setOverlay("history");
  };

  const currentText = () => (editor.current ? stateToText(editor.current.getEditorState()) : note.text);

  const toggle = (panel: Overlay) => setOverlay((current) => (current === panel ? null : panel));
  const close = useCallback(() => setOverlay(null), []);
  const stopFinding = useCallback(() => setFinding(null), []);

  const commands: Command[] = [
    { id: "new", group: "Note", title: "New note", keys: "mod+n", run: () => void newNote() },
    { id: "save", group: "Note", title: "Save", keys: "mod+s", run: () => void save() },
    { id: "library", group: "Note", title: "All notes", keys: "mod+\\", run: () => toggle("library") },
    { id: "rename", group: "Note", title: "Rename or move this note", run: () => focusTitle() },
    { id: "history", group: "Note", title: "Earlier versions", keys: "mod+shift+h", run: () => void showHistory() },
    { id: "import", group: "Note", title: "Import Markdown or text", run: () => void library.importFile() },
    { id: "reveal", group: "Note", title: "Show the notes folder", run: () => void library.reveal() },
    { id: "find", group: "Write", title: "Find and replace", keys: "mod+f", run: () => setFinding(selectedText()) },
    { id: "sprint", group: "Write", title: sprint.running ? "Stop the writing sprint" : "Start a writing sprint", on: sprint.running, run: toggleSprint },
    { id: "stats", group: "Write", title: "Writing days and daily goal", run: () => setOverlay("stats") },
    { id: "format", group: "Write", title: "Turn typed Markdown into formatting", run: () => void formatMarkdown() },
    { id: "focus", group: "View", title: "Focus mode", keys: "mod+shift+f", on: focus.focusing, run: focus.toggle },
    { id: "typewriter", group: "View", title: "Typewriter mode", keys: "mod+shift+t", on: preferences.typewriter, run: () => setPreferences({ typewriter: !preferences.typewriter }) },
    { id: "fullscreen", group: "View", title: "Full screen", keys: "f11", run: () => void toggleFullScreen() },
    ...THEMES.map(({ id, label }) => ({
      id: `theme-${id}`,
      group: "View" as const,
      title: `Theme: ${label}`,
      on: preferences.theme === id,
      run: () => setTheme(id),
    })),
    { id: "larger", group: "View", title: "Larger text", keys: "mod+=", run: () => zoom(1) },
    { id: "smaller", group: "View", title: "Smaller text", keys: "mod+-", run: () => zoom(-1) },
    { id: "normal", group: "View", title: "Normal text size", keys: "mod+0", run: () => zoom(0) },
    { id: "cat", group: "View", title: preferences.cat ? "Put the cat out" : "Let the cat in", run: () => setCat(preferences.cat ? null : preferences.coat) },
    ...(preferences.cat ? [{ id: "dare", group: "View" as const, title: "Dare the cat to knock a letter off", run: dareCat }] : []),
    { id: "music", group: "View", title: "Music", run: () => toggle("music") },
    { id: "settings", group: "View", title: "Settings", keys: "mod+,", run: () => toggle("settings") },
    { id: "shortcuts", group: "View", title: "Keyboard shortcuts", keys: "mod+/", run: () => toggle("shortcuts") },
    { id: "picture", group: "Export", title: "Share this sentence as a picture", keys: "mod+shift+p", run: showPicture },
    { id: "replay", group: "Export", title: "Watch this note write itself", run: () => setOverlay("replay") },
    { id: "pdf", group: "Export", title: "Export as PDF or print", keys: "mod+p", run: () => window.print() },
    { id: "markdown", group: "Export", title: "Export as Markdown", run: () => void exportAs("md") },
    { id: "html", group: "Export", title: "Export as a web page", run: () => void exportAs("html") },
    { id: "text", group: "Export", title: "Export as plain text", run: () => void exportAs("txt") },
  ];

  // ---- keyboard ----------------------------------------------------------

  const canLeave = focus.focusing && !overlay && finding === null;
  const keyboard = useRef({ commands, canLeave, leave: focus.leave });
  keyboard.current = { commands, canLeave, leave: focus.leave };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (pressed(event, "mod+k")) {
        event.preventDefault();
        return setOverlay((current) => (current === "palette" ? null : "palette"));
      }
      const { commands, canLeave, leave } = keyboard.current;
      if (canLeave && event.key === "Escape" && !event.isComposing && !(event.target as Element).closest?.("input")) {
        event.preventDefault();
        event.stopPropagation();
        return void leave();
      }
      const command = commands.find(({ keys }) => keys && pressed(event, keys));
      if (!command) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat || command.id === "larger" || command.id === "smaller") command.run();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Once everything is closed, the keyboard belongs to the text again, unless
  // the command that was chosen has just taken it.
  useEffect(() => {
    if (overlay) return;
    const timer = setTimeout(() => {
      if (document.activeElement === document.body) refocus(editor.current);
    });
    return () => clearTimeout(timer);
  }, [overlay]);

  const headings = useMemo<Heading[]>(() => {
    if (overlay !== "palette" || !editor.current) return [];
    return editor.current.getEditorState().read(() =>
      $getRoot()
        .getChildren()
        .filter($isHeadingNode)
        .map((node) => ({ key: node.getKey(), text: node.getTextContent() }))
        .filter((heading) => heading.text.trim()),
    );
  }, [overlay]);

  const goToHeading = useCallback((key: string) => {
    editor.current?.update(() => {
      const node = $getNodeByKey(key);
      if ($isElementNode(node)) node.selectStart();
    });
    editor.current?.getElementByKey(key)?.scrollIntoView({ block: "center" });
  }, []);

  const isBusy = !!overlay || finding !== null;

  return (
    <div className="app flex h-screen flex-col bg-bg text-ink" data-quiet={quiet && !isBusy && (preferences.quiet || focus.focusing)} data-focus={focus.focusing} data-busy={isBusy}>
      <TopBar
        name={note.name}
        status={status}
        autoSave={preferences.autoSave}
        musicOn={music.playing}
        onRename={(name) => session.rename(note.name, name)}
        onNamed={() => refocus(editor.current)}
        onLibrary={() => toggle("library")}
        onPalette={() => setOverlay("palette")}
        onMusic={() => toggle("music")}
        onSettings={() => toggle("settings")}
      />
      {ready ? (
        <Editor
          key={note.key}
          note={note}
          width={WIDTHS.find((w) => w.id === preferences.width)?.width ?? WIDTHS[1].width}
          centered={preferences.typewriter || focus.focusing}
          lit={focus.focusing ? preferences.focusOn : null}
          finding={finding}
          onStopFinding={stopFinding}
          onEdit={onEdit}
          onReady={onReady}
          onPicture={showPicture}
        />
      ) : (
        <div className="flex-1" />
      )}
      <StatusBar
        words={words}
        today={today}
        goal={preferences.goal}
        sprint={{ ...sprint, toggle: toggleSprint }}
        focusing={focus.focusing}
        typewriter={preferences.typewriter}
        onStats={() => setOverlay("stats")}
        onHistory={() => void showHistory()}
        onReplay={preferences.replays ? () => setOverlay("replay") : null}
        onFocusMode={focus.toggle}
        onTypewriter={() => setPreferences({ typewriter: !preferences.typewriter })}
      />

      {overlay === "library" && (
        <Library library={library} current={note.name} onOpen={(name) => void openNote(name).then(close)} onClose={close} />
      )}
      {overlay === "settings" && (
        <SettingsPanel
          preferences={preferences}
          style={note}
          onChange={setPreferences}
          onTheme={setTheme}
          onStyle={setStyle}
          onCat={setCat}
          onClose={close}
        />
      )}
      {overlay === "music" && <MusicPlayer music={music} onClose={close} />}
      {overlay === "palette" && (
        <Palette
          backend={backend}
          commands={commands}
          entries={library.entries}
          headings={headings}
          onOpen={openNote}
          onHeading={goToHeading}
          onClose={close}
        />
      )}
      {overlay === "history" && note.name && (
        <HistoryView
          backend={backend}
          name={note.name}
          current={currentText()}
          onRestore={(version) => void restoreVersion(version)}
          onClose={close}
        />
      )}
      {overlay === "stats" && (
        <StatsView log={log} goal={preferences.goal} onGoal={(goal) => setPreferences({ goal })} onClose={close} />
      )}
      {overlay === "picture" && (
        <PictureView
          text={chosen}
          font={note.font}
          theme={theme}
          coat={preferences.coat}
          onSave={(picture) => saveFile("png", picture)}
          onError={(message) => show("error", message)}
          onClose={close}
        />
      )}
      {overlay === "replay" && (
        <ReplayView
          text={currentText()}
          font={note.font}
          theme={theme}
          coat={preferences.coat}
          remembers={preferences.replays}
          onRemember={rememberWriting}
          load={() => session.recording()}
          onForget={() => session.forgetRecording()}
          onSave={(video) => saveFile("mp4", video)}
          onError={(message) => show("error", message)}
          onClose={close}
        />
      )}
      {overlay === "shortcuts" && <Shortcuts commands={commands} onClose={close} />}
      <Toasts toasts={toasts} onDismiss={dismiss} />
      {preferences.cat && (
        <CatCursor
          ref={cat}
          coat={preferences.coat}
          sounds={preferences.meows}
          dancing={music.playing}
          playful={preferences.pranks && !focus.focusing && !isBusy}
          theme={theme}
          door={door.current}
        />
      )}
      <IntroAnimation />
    </div>
  );
}

const selectedText = () => window.getSelection()?.toString().split("\n")[0] ?? "";

function focusTitle() {
  const title = document.getElementById("note-title") as HTMLInputElement | null;
  title?.focus();
  title?.select();
}
