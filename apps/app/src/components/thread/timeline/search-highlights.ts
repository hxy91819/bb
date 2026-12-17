import { useEffect, type RefObject } from "react";
import { useTimelinePaneThreadId } from "@/lib/timeline-viewport";

const name = "bb-thread-search";
const graphemes = new Intl.Segmenter();
const queries = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();
function fold(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase();
}

export function showSearchHighlights(threadId: string, value: string) {
  queries.set(threadId, fold(value));
  for (const refresh of listeners.get(threadId) ?? []) refresh();
  return () => {
    queries.delete(threadId);
    for (const refresh of listeners.get(threadId) ?? []) refresh();
  };
}

function* ranges(body: HTMLElement, query: string) {
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const groups: Text[][] = [];
  let block: Element | null = null;
  for (
    let node = walker.nextNode();
    node instanceof Text;
    node = walker.nextNode()
  ) {
    const parent = node.parentElement;
    if (
      !parent ||
      parent.closest(
        'button,[hidden],[aria-hidden="true"],[role="button"],[contenteditable="true"]',
      )
    ) {
      block = null;
      continue;
    }
    const next =
      parent.closest("p,li,pre,blockquote,h1,h2,h3,h4,h5,h6,td,th,div") ?? body;
    if (block !== next) groups.push([]);
    block = next;
    groups.at(-1)?.push(node);
  }
  for (const group of groups) {
    const text = group.map((n) => n.data).join("");
    const normalized = fold(text);
    if (!normalized.includes(query)) continue;
    const offsets: number[] = [];
    for (const { index, segment } of graphemes.segment(text)) {
      for (let i = 0, length = fold(segment).length; i < length; i++)
        offsets.push(index);
    }
    offsets.push(text.length);
    let cursor = 0;
    let base = 0;
    function point(pos: number): [Text, number] {
      while (cursor < group.length - 1 && base + group[cursor].length < pos) {
        base += group[cursor++].length;
      }
      return [group[cursor], pos - base];
    }
    for (
      let i = normalized.indexOf(query);
      i >= 0;
      i = normalized.indexOf(query, i + query.length)
    ) {
      const range = document.createRange();
      range.setStart(...point(offsets[i]));
      let end = i + query.length;
      while (end < offsets.length - 1 && offsets[end] === offsets[end - 1])
        end++;
      range.setEnd(...point(offsets[end]));
      yield range;
    }
  }
}

export function useMessageHighlights(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  const id = useTimelinePaneThreadId();
  useEffect(() => {
    const body = ref.current;
    const registry = globalThis.CSS?.highlights;
    if (
      !id ||
      !enabled ||
      !body ||
      !registry ||
      typeof Highlight === "undefined"
    )
      return;
    const subscribers = listeners.get(id) ?? new Set<() => void>();
    listeners.set(id, subscribers);
    let owned: Range[] = [];
    let observer: MutationObserver | undefined;
    function clear() {
      const highlight = registry.get(name);
      for (const range of owned) highlight?.delete(range);
      if (highlight?.size === 0) registry.delete(name);
      owned = [];
    }
    const refresh = () => {
      clear();
      const query = queries.get(id);
      if (!query) {
        observer?.disconnect();
        observer = undefined;
        return;
      }
      if (!observer) {
        observer = new MutationObserver(refresh);
        observer.observe(body, {
          subtree: true,
          characterData: true,
          childList: true,
        });
      }
      owned = Array.from(ranges(body, query));
      if (!owned.length) return;
      const highlight = registry.get(name) ?? new Highlight();
      for (const range of owned) highlight.add(range);
      registry.set(name, highlight);
    };
    subscribers.add(refresh);
    refresh();
    return () => {
      observer?.disconnect();
      clear();
      subscribers.delete(refresh);
      if (!subscribers.size) listeners.delete(id);
    };
  }, [id, enabled, ref]);
}
