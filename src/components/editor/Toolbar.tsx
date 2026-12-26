import { $isLinkNode, TOGGLE_LINK_COMMAND } from "@lexical/link";
import {
  $isListNode,
  INSERT_CHECK_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  ListNode,
  REMOVE_LIST_COMMAND,
} from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $createHeadingNode, $createQuoteNode, $isHeadingNode, $isQuoteNode } from "@lexical/rich-text";
import { $setBlocksType } from "@lexical/selection";
import { $findMatchingParent, $getNearestNodeOfType } from "@lexical/utils";
import {
  $createParagraphNode,
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  type ElementNode,
  type TextFormatType,
} from "lexical";
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  ImageIcon,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Strikethrough,
  TextQuote,
  Underline,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toLink } from "../../lib/links";
import { showKeys } from "../../lib/keys";
import { refocus } from "./dom";

type Block = "h1" | "h2" | "quote" | "bullet" | "number" | "check" | "other";

const FORMATS: { type: TextFormatType; label: string; icon: LucideIcon; keys?: string }[] = [
  { type: "bold", label: "Bold", icon: Bold, keys: "mod+b" },
  { type: "italic", label: "Italic", icon: Italic, keys: "mod+i" },
  { type: "underline", label: "Underline", icon: Underline, keys: "mod+u" },
  { type: "strikethrough", label: "Strikethrough", icon: Strikethrough },
  { type: "code", label: "Code", icon: Code },
];

const BLOCKS: { type: Block; label: string; icon: LucideIcon }[] = [
  { type: "h1", label: "Heading", icon: Heading1 },
  { type: "h2", label: "Subheading", icon: Heading2 },
  { type: "quote", label: "Quote", icon: TextQuote },
  { type: "bullet", label: "Bulleted list", icon: List },
  { type: "number", label: "Numbered list", icon: ListOrdered },
  { type: "check", label: "Checklist", icon: ListChecks },
];

interface Active {
  formats: Set<TextFormatType>;
  block: Block;
  link: string | null;
}

/** Appears above selected text. */
export default function Toolbar({ onPicture }: { onPicture: () => void }) {
  const [editor] = useLexicalComposerContext();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [active, setActive] = useState<Active>({ formats: new Set(), block: "other", link: null });
  const [linkText, setLinkText] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);

  const place = useCallback(() => {
    const selection = window.getSelection();
    const root = editor.getRootElement();
    if (pressed.current || !selection?.rangeCount || selection.isCollapsed || !root?.contains(selection.anchorNode)) {
      setAnchor(null);
      return;
    }
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    setAnchor(rect.width || rect.height ? rect : null);
  }, [editor]);

  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {
          const selection = $getSelection();
          if ($isRangeSelection(selection)) setActive($readActive(selection));
        });
        place();
      }),
    [editor, place],
  );

  useEffect(() => {
    // Wait for the mouse to be released: the bar shouldn't chase a selection.
    const down = (event: PointerEvent) => {
      if (bar.current?.contains(event.target as Node)) return;
      pressed.current = true;
      setLinkText(null);
    };
    const up = () => {
      pressed.current = false;
      setTimeout(place);
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("selectionchange", place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("selectionchange", place);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [place]);

  const linking = linkText !== null;
  const lastAnchor = useRef<DOMRect | null>(null);
  if (anchor) lastAnchor.current = anchor;
  // Typing a link address moves the browser's selection into the field.
  const at = anchor ?? (linking ? lastAnchor.current : null);

  useLayoutEffect(() => {
    if (!at || !bar.current) return;
    const { offsetWidth: width, offsetHeight: height } = bar.current;
    const left = Math.min(Math.max(at.left + at.width / 2 - width / 2, 8), window.innerWidth - width - 8);
    const above = at.top - height - 10;
    bar.current.style.left = `${left}px`;
    bar.current.style.top = `${above > 8 ? above : Math.min(at.bottom + 10, window.innerHeight - height - 8)}px`;
  }, [at, linking]);

  if (!at) return null;

  const setBlock = (type: Block) => {
    const off = active.block === type;
    if (type === "bullet" || type === "number" || type === "check") {
      const insert = {
        bullet: INSERT_UNORDERED_LIST_COMMAND,
        number: INSERT_ORDERED_LIST_COMMAND,
        check: INSERT_CHECK_LIST_COMMAND,
      }[type];
      editor.dispatchCommand(off ? REMOVE_LIST_COMMAND : insert, undefined);
      return;
    }
    editor.update(() => {
      const create = (): ElementNode => {
        if (off) return $createParagraphNode();
        return type === "quote" ? $createQuoteNode() : $createHeadingNode(type as "h1" | "h2");
      };
      $setBlocksType($getSelection(), create);
    });
  };

  const applyLink = () => {
    const url = toLink(linkText ?? "");
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, url);
    setLinkText(null);
    refocus(editor);
  };

  return createPortal(
    <div
      ref={bar}
      role="toolbar"
      aria-label="Formatting"
      className="surface is-small no-print fixed z-40 flex animate-in items-center gap-0.5 rounded-xl p-1 text-ink duration-150 fade-in zoom-in-95"
    >
      {linking ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            applyLink();
          }}
        >
          <input
            autoFocus
            aria-label="Link address"
            placeholder="Paste or type a link"
            value={linkText}
            onChange={(e) => setLinkText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.stopPropagation();
              setLinkText(null);
              refocus(editor);
            }}
            className="w-64 bg-transparent px-2.5 py-1 text-sm outline-none placeholder:text-muted"
          />
          <button type="submit" className="rounded-lg px-2.5 py-1 text-sm font-medium text-accent hover:bg-hover">
            {linkText.trim() ? "Link" : "Remove"}
          </button>
        </form>
      ) : (
        <>
          {FORMATS.map(({ type, label, icon, keys }) => (
            <ToolButton
              key={type}
              label={keys ? `${label} (${showKeys(keys)})` : label}
              icon={icon}
              active={active.formats.has(type)}
              onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, type)}
            />
          ))}
          <ToolButton label="Link" icon={Link} active={!!active.link} onClick={() => setLinkText(active.link ?? "")} />
          <span className="mx-1 h-5 w-px bg-line" />
          {BLOCKS.map(({ type, label, icon }) => (
            <ToolButton key={type} label={label} icon={icon} active={active.block === type} onClick={() => setBlock(type)} />
          ))}
          <span className="mx-1 h-5 w-px bg-line" />
          <ToolButton label="Share as a picture" icon={ImageIcon} active={false} onClick={onPicture} />
        </>
      )}
    </div>,
    document.body,
  );
}

function $readActive(selection: NonNullable<ReturnType<typeof $getSelection>>): Active {
  if (!$isRangeSelection(selection)) return { formats: new Set(), block: "other", link: null };
  const node = selection.anchor.getNode();
  const formats = new Set(FORMATS.map((f) => f.type).filter((type) => selection.hasFormat(type)));
  const link = $findMatchingParent(node, $isLinkNode);
  const list = $getNearestNodeOfType(node, ListNode);
  const top = $findMatchingParent(node, (n) => $isHeadingNode(n) || $isQuoteNode(n));
  let block: Block = "other";
  if ($isListNode(list)) block = list.getListType();
  else if ($isQuoteNode(top)) block = "quote";
  else if ($isHeadingNode(top) && (top.getTag() === "h1" || top.getTag() === "h2")) block = top.getTag() as Block;
  return { formats, block, link: $isLinkNode(link) ? link.getURL() : null };
}

function ToolButton(props: { label: string; icon: LucideIcon; active: boolean; onClick: () => void }) {
  const Icon = props.icon;
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      // Keep the selection while the button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={props.onClick}
      className={`rounded-lg p-1.5 transition-colors ${props.active ? "bg-ink text-bg" : "hover:bg-hover"}`}
    >
      <Icon size={16} strokeWidth={2} />
    </button>
  );
}
