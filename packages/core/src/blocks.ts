import { $isQuoteNode } from '@lexical/rich-text';
import { $findMatchingParent, $insertNodeToNearestRoot } from '@lexical/utils';
import {
  $createParagraphNode,
  $getSelection,
  $isDecoratorNode,
  $isElementNode,
  $isParagraphNode,
  $isRangeSelection,
  type ElementNode,
  type LexicalNode,
} from 'lexical';
import { BLOCK_TYPE_PREFIX } from './nodes/blockElementNode';

/** A paragraph, list or table, but also a rule or a placeholder, which are decorator nodes. */
export function $isBlock(node: LexicalNode): boolean {
  return ($isElementNode(node) || $isDecoratorNode(node)) && !node.isInline();
}

/** Puts runs of loose inline content of a wrapper into paragraphs, so the wrapper holds only blocks. */
export function $wrapLooseInline(wrapper: ElementNode): void {
  let paragraph: ElementNode | null = null;
  for (const child of wrapper.getChildren()) {
    if ($isBlock(child)) {
      paragraph = null;
      continue;
    }
    if (!paragraph) {
      paragraph = $createParagraphNode();
      child.insertBefore(paragraph);
    }
    paragraph.append(child);
  }
}

function $isWrapper(node: LexicalNode | null): boolean {
  return $isQuoteNode(node) || (node?.getType().startsWith(BLOCK_TYPE_PREFIX) ?? false);
}

/**
 * Inserts a block without content at the cursor. Inside a quote or a block
 * element it stays in there. Lexical's own helper splits every parent up to
 * the root, which leaves a second, empty wrapper behind.
 */
export function $insertBlock(node: LexicalNode): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;
  const block = $findMatchingParent(selection.focus.getNode(), (parent) => $isBlock(parent) && $isWrapper(parent.getParent()));
  if (!block) {
    $insertNodeToNearestRoot(node);
    return;
  }
  if ($isParagraphNode(block) && block.isEmpty()) {
    block.insertBefore(node);
    return;
  }
  if ($isParagraphNode(block)) {
    // Splits at the cursor, at the end it adds the empty paragraph to go on typing.
    const { key, offset, type } = selection.focus;
    selection.anchor.set(key, offset, type);
    selection.insertParagraph()?.insertBefore(node);
    return;
  }
  block.insertAfter(node);
  if (!node.getNextSibling()) node.insertAfter($createParagraphNode());
  node.selectNext();
}
