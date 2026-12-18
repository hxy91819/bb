import { Placeholder } from "@tiptap/extensions/placeholder";
import Blockquote from "@tiptap/extension-blockquote";
import Document from "@tiptap/extension-document";
import HardBreak from "@tiptap/extension-hard-break";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions/undo-redo";
import { TrailingNode } from "@tiptap/extensions/trailing-node";
import type { AnyExtension } from "@tiptap/react";
import {
  PromptDecorationExtension,
  type PromptDecorationExtensionOptions,
} from "./prompt-decoration-extension";
import { PromptMentionExtension } from "./prompt-mention-extension";

interface PromptEditorExtensionsOptions extends PromptDecorationExtensionOptions {
  getPlaceholder: () => string;
}

export function promptEditorExtensions({
  getPlaceholder,
  getDecorationSources,
  onRuleError,
}: PromptEditorExtensionsOptions): AnyExtension[] {
  return [
    Blockquote.extend({
      addNodeView() {
        return ({ editor, getPos }) => {
          const dom = document.createElement("blockquote");
          const contentDOM = document.createElement("div");
          contentDOM.className = "prompt-quote-content";
          const button = document.createElement("button");
          button.type = "button";
          button.contentEditable = "false";
          button.dataset.promptboxExpandedOnly = "";
          button.className = "prompt-remove-quote";
          button.setAttribute("aria-label", "Remove quote");
          button.title = "Remove quote";
          const pill = document.createElement("span");
          pill.setAttribute("aria-hidden", "true");
          const svg = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "svg",
          );
          svg.setAttribute("width", "12");
          svg.setAttribute("height", "12");
          svg.setAttribute("viewBox", "0 0 24 24");
          svg.setAttribute("fill", "none");
          svg.setAttribute("stroke", "currentColor");
          svg.setAttribute("stroke-width", "2");
          svg.setAttribute("stroke-linecap", "round");
          const path = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "path",
          );
          path.setAttribute("d", "m6 6 12 12M6 18 18 6");
          svg.append(path);
          pill.append(svg);
          button.append(pill);
          button.onpointerdown = (event) => event.preventDefault();
          button.onmousedown = (event) => event.preventDefault();
          button.onclick = () => {
            const pos = getPos();
            if (pos === undefined || !editor.isEditable) return;
            const node = editor.state.doc.nodeAt(pos);
            if (node?.type.name !== "blockquote") return;
            editor.view.dispatch(
              editor.state.tr.delete(pos, pos + node.nodeSize),
            );
            editor.view.focus();
          };
          dom.append(button, contentDOM);
          return {
            dom,
            contentDOM,
            stopEvent: (event) =>
              event.target instanceof Node && button.contains(event.target),
          };
        };
      },
    }),
    Document,
    HardBreak,
    UndoRedo,
    Paragraph,
    Text,
    TrailingNode,
    Placeholder.configure({
      placeholder: () => getPlaceholder(),
    }),
    PromptMentionExtension,
    PromptDecorationExtension.configure({
      ...(getDecorationSources !== undefined ? { getDecorationSources } : {}),
      ...(onRuleError !== undefined ? { onRuleError } : {}),
    }),
  ];
}
