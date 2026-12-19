import { camelize, isBlank } from "@blazetrails/activesupport";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import type { Html5DocumentFragment, Html5Node } from "@blazetrails/nokogiri";
import { ActionText } from "./action-text.js";

type PlainTextNode = Html5Node | Html5DocumentFragment;

export class BottomUpReducer {
  private _node: PlainTextNode;
  private _values: Map<number, string>;

  constructor(node: PlainTextNode) {
    this._node = node;
    this._values = new Map();
  }

  /** @inventedArm pointerId — CONVERGEABLE nokogiri-gumbo-builds-libxml-tree */
  reduce(block: (n: PlainTextNode, childValues: string[]) => string): string {
    this.traverseBottomUp(this._node, (n) => {
      const childValues = n.children.toA().map((child) => this._values.get(child.pointerId)!);
      this._values.set(n.pointerId, block(n, childValues));
    });
    return this._values.get(this._node.pointerId)!;
  }

  /** @internal */
  private traverseBottomUp(node: PlainTextNode, block: (n: PlainTextNode) => void): void {
    const callStack: PlainTextNode[] = [node];
    const processingStack: PlainTextNode[] = [];

    while (callStack.length !== 0) {
      node = callStack.pop()!;
      processingStack.push(node);
      for (const child of node.children.toA()) callStack.push(child);
    }

    processingStack.reverse().forEach(block);
  }
}

export const PlainTextConversion = {
  nodeToPlainText(node: PlainTextNode): string {
    return this.removeTrailingNewlines(
      new BottomUpReducer(node).reduce((n, childValues) => this.plainTextForNode(n, childValues)),
    );
  },

  /** @internal */
  plainTextForNode(node: PlainTextNode, childValues: string[]): string {
    if (rbObjRespondTo(this, this.plainTextMethodForNode(node))) {
      return (this as unknown as Record<string, PlainTextMethod>)[
        this.plainTextMethodForNode(node)
      ](node as never, childValues);
    } else {
      return this.plainTextForChildValues(childValues);
    }
  },

  /** @internal */
  plainTextMethodForNode(node: PlainTextNode): string {
    return `plainTextFor${camelize(String((node as { name?: string }).name))}Node`;
  },

  /** @internal */
  plainTextForChildValues(childValues: string[]): string {
    return childValues.join("");
  },

  /** @internal */
  plainTextForUnsupportedNode(_node: Html5Node, _childValues: string[]): string {
    return "";
  },

  /** @internal */
  plainTextForBlock(_node: PlainTextNode, childValues: string[]): string {
    return `${this.removeTrailingNewlines(this.plainTextForChildValues(childValues))}\n\n`;
  },

  /** @internal */
  plainTextForList(node: Html5Node, childValues: string[]): string {
    return `${this.breakIfNestedList(node, this.plainTextForBlock(node, childValues))}`;
  },

  /** @internal */
  plainTextForBrNode(_node: Html5Node, _childValues: string[]): string {
    return "\n";
  },

  /** @internal */
  plainTextForTextNode(node: Html5Node, _childValues: string[]): string {
    return this.removeTrailingNewlines(node.text());
  },

  /** @internal */
  plainTextForDivNode(_node: Html5Node, childValues: string[]): string {
    return `${this.removeTrailingNewlines(this.plainTextForChildValues(childValues))}\n`;
  },

  /** @internal */
  plainTextForFigcaptionNode(_node: Html5Node, childValues: string[]): string {
    return `[${this.removeTrailingNewlines(this.plainTextForChildValues(childValues))}]`;
  },

  /** @internal */
  plainTextForBlockquoteNode(node: Html5Node, childValues: string[]): string {
    let text = this.plainTextForBlock(node, childValues);
    if (isBlank(text)) return "“”";

    const rindex = [...text.matchAll(/\S/g)].at(-1)!.index + 1;
    text = `${text.slice(0, rindex)}”${text.slice(rindex)}`;
    const index = text.search(/\S/);
    text = `${text.slice(0, index)}“${text.slice(index)}`;
    return text;
  },

  /** @internal */
  plainTextForLiNode(node: Html5Node, childValues: string[]): string {
    const bullet = this.bulletForLiNode(node);
    const text = this.removeTrailingNewlines(this.plainTextForChildValues(childValues));
    const indentation = this.indentationForLiNode(node);

    return `${indentation ?? ""}${bullet} ${text}\n`;
  },

  /** @internal */
  removeTrailingNewlines(text: string): string {
    return chomp(text, "");
  },

  /** @internal */
  bulletForLiNode(node: Html5Node): string {
    if (this.listNodeNameForLiNode(node) === "ol") {
      const index = node.parent!.elements.index(node)!;
      return `${index + 1}.`;
    } else {
      return "•";
    }
  },

  /** @internal */
  listNodeNameForLiNode(node: Html5Node): string | null {
    for (const ancestor of node.ancestors()) {
      if (/^[uo]l$/.test(ancestor.name)) return ancestor.name;
    }
    return null;
  },

  /** @internal */
  indentationForLiNode(node: Html5Node): string | null {
    const depth = this.listNodeDepthForNode(node);
    if (depth > 1) {
      return "  ".repeat(depth - 1);
    }
    return null;
  },

  /** @internal */
  listNodeDepthForNode(node: Html5Node): number {
    return node
      .ancestors()
      .map((ancestor) => ancestor.name)
      .filter((name) => /^[uo]l$/.test(name)).length;
  },

  /** @internal */
  breakIfNestedList(node: Html5Node, text: string): string {
    if (this.listNodeDepthForNode(node) > 0) {
      return `\n${text}`;
    } else {
      return text;
    }
  },

  BottomUpReducer,
};

type PlainTextMethod = (node: never, childValues: string[]) => string;

for (const element of ["script", "style"]) {
  (PlainTextConversion as Record<string, unknown>)[`plainTextFor${camelize(element)}Node`] =
    PlainTextConversion.plainTextForUnsupportedNode;
}

for (const element of ["h1", "p"]) {
  (PlainTextConversion as Record<string, unknown>)[`plainTextFor${camelize(element)}Node`] =
    PlainTextConversion.plainTextForBlock;
}

for (const element of ["ul", "ol"]) {
  (PlainTextConversion as Record<string, unknown>)[`plainTextFor${camelize(element)}Node`] =
    PlainTextConversion.plainTextForList;
}

ActionText.PlainTextConversion = PlainTextConversion;
