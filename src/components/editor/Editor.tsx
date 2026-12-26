import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { CheckListPlugin } from "@lexical/react/LexicalCheckListPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { HorizontalRulePlugin } from "@lexical/react/LexicalHorizontalRulePlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { $isListItemNode } from "@lexical/list";
import { $findMatchingParent } from "@lexical/utils";
import {
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_LOW,
  HISTORY_MERGE_TAG,
  INDENT_CONTENT_COMMAND,
  KEY_ESCAPE_COMMAND,
  KEY_TAB_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  type EditorThemeClasses,
  type LexicalEditor,
} from "lexical";
import { useEffect, useState } from "react";
import quotes from "../../assets/motivationalQuotes.json";
import { fontFamily, type FocusOn } from "../../lib/appearance";
import { MARKDOWN, NODES, stateToText } from "../../lib/document";
import { isWebLink, openLink } from "../../lib/links";
import type { OpenNote, Writing } from "../../lib/session";
import FindBar from "./FindBar";
import FocusPlugin from "./FocusPlugin";
import Toolbar from "./Toolbar";

const theme: EditorThemeClasses = {
  text: {
    underline: "text-underline",
    strikethrough: "text-strike",
    underlineStrikethrough: "text-underline-strike",
    code: "inline-code",
  },
  code: "code-block",
  hr: "rule",
  hrSelected: "is-selected",
  list: {
    listitemChecked: "check-item is-checked",
    listitemUnchecked: "check-item",
    nested: { listitem: "nested-item" },
  },
};

interface EditorProps {
  note: OpenNote;
  width: string;
  /** Hold the line being written in place. */
  centered: boolean;
  /** What stays lit in focus mode; null outside it. */
  lit: FocusOn | null;
  /** What to look for, or null when not searching. */
  finding: string | null;
  onStopFinding: () => void;
  onEdit: (key: number, read: () => Writing) => void;
  onReady: (editor: LexicalEditor) => void;
  onPicture: () => void;
}

/** Give this `key={note.key}`: each note gets its own editor and undo history. */
export default function Editor({ note, width, centered, lit, finding, onStopFinding, onEdit, onReady, onPicture }: EditorProps) {
  const [quote] = useState(() => quotes[Math.floor(Math.random() * quotes.length)]);
  const font = { fontFamily: fontFamily(note.font), fontSize: note.fontSize };

  return (
    <LexicalComposer
      initialConfig={{
        namespace: "writeSimply",
        nodes: NODES,
        theme,
        editorState: note.content,
        onError: (error) => console.error(error),
      }}
    >
      <main className="page relative min-h-0 flex-1 overflow-y-auto">
        <div className="relative mx-auto min-h-full" style={{ maxWidth: width, ...font }}>
          <RichTextPlugin
            contentEditable={<ContentEditable className="writing" aria-label="Note" />}
            placeholder={
              <div
                className="opening no-print pointer-events-none absolute inset-x-0 top-0 text-muted opacity-70 select-none"
                aria-hidden
              >
                {quote}
              </div>
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
        </div>
      </main>
      <HistoryPlugin />
      <ListPlugin />
      <CheckListPlugin />
      <LinkPlugin validateUrl={isWebLink} />
      <HorizontalRulePlugin />
      <MarkdownShortcutPlugin transformers={MARKDOWN} />
      <TabPlugin />
      <EscapePlugin />
      <LinkClickPlugin />
      <EditPlugin noteKey={note.key} onEdit={onEdit} onReady={onReady} />
      <FocusPlugin centered={centered} lit={lit} />
      <Toolbar onPicture={onPicture} />
      {finding !== null && <FindBar key={finding} initial={finding} onClose={onStopFinding} />}
    </LexicalComposer>
  );
}

function EditPlugin({ noteKey, onEdit, onReady }: { noteKey: number } & Pick<EditorProps, "onEdit" | "onReady">) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    onReady(editor);
    editor.focus();
  }, [editor, onReady]);

  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves, tags }) => {
        // Moving the cursor and setting up the editor are not edits.
        if ((!dirtyElements.size && !dirtyLeaves.size) || tags.has(HISTORY_MERGE_TAG)) return;
        onEdit(noteKey, () => ({
          get content() {
            return JSON.stringify(editorState.toJSON());
          },
          get text() {
            return stateToText(editorState);
          },
        }));
      }),
    [editor, noteKey, onEdit],
  );
  return null;
}

/** Escape lets go of a selection. By itself the editor would drop the cursor, too. */
function EscapePlugin() {
  const [editor] = useLexicalComposerContext();
  useEffect(
    () =>
      editor.registerCommand(
        KEY_ESCAPE_COMMAND,
        () => {
          const selection = $getSelection();
          if ($isRangeSelection(selection)) {
            const { key, offset, type } = selection.focus;
            selection.anchor.set(key, offset, type);
          }
          return true;
        },
        COMMAND_PRIORITY_LOW,
      ),
    [editor],
  );
  return null;
}

/** Tab indents a list item, and types two spaces anywhere else. */
function TabPlugin() {
  const [editor] = useLexicalComposerContext();
  useEffect(
    () =>
      editor.registerCommand(
        KEY_TAB_COMMAND,
        (event) => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return false;
          const inList = $findMatchingParent(selection.anchor.getNode(), $isListItemNode);
          if (!inList && event.shiftKey) return false;
          event.preventDefault();
          if (inList) editor.dispatchCommand(event.shiftKey ? OUTDENT_CONTENT_COMMAND : INDENT_CONTENT_COMMAND, undefined);
          else selection.insertText("  ");
          return true;
        },
        COMMAND_PRIORITY_LOW,
      ),
    [editor],
  );
  return null;
}

/** A plain click edits a link; with ⌘ or Ctrl it opens in the browser. */
function LinkClickPlugin() {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest("a");
      if (!link) return;
      event.preventDefault();
      if (event.metaKey || event.ctrlKey) openLink(link.href);
    };
    return editor.registerRootListener((root, previous) => {
      previous?.removeEventListener("click", click);
      root?.addEventListener("click", click);
    });
  }, [editor]);
  return null;
}
