import type { DefaultTreeAdapterMap } from "parse5";
import { include } from "@blazetrails/ruby-compat/include";
import type { StringIO } from "@blazetrails/ruby-compat/string-io";
import { encode } from "@blazetrails/ruby-compat/string/encode";

import { HTML5 } from "../namespaces.js";
import type { DocumentFragment as XmlDocumentFragment } from "../xml/document-fragment.js";
import type { Attr } from "../xml/attr.js";
import { Node as XmlNode } from "../xml/node.js";
import type { NodeSet } from "../xml/node-set.js";
import { SaveOptions } from "../xml/node/save-options.js";
import * as Searchable from "../xml/searchable.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- types the parse5 primitives XML::Node answers for an HTML5 tree.
export interface Node {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _node: DefaultTreeAdapterMap["childNode"];
  get name(): string;
  get attributeNodes(): Attr[];
  get nextSibling(): Node | null;
  get parent(): Node | null;
  set parent(parentNode: Node | XmlDocumentFragment);
  dup(level?: number, newParentDoc?: unknown): Node;
  get(name: string): string | null;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above.
export class Node extends XmlNode {
  declare css: (...args: unknown[]) => NodeSet;
  declare atCss: (...args: unknown[]) => Node | null;
  declare xpath: (...args: unknown[]) => NodeSet;
  declare atXpath: (...args: unknown[]) => Node | null;
  declare search: (...args: unknown[]) => NodeSet;
  declare at: (...args: unknown[]) => Node | null;

  /** @missingRailsArgs join — PERMANENT */
  override innerHtml(
    options: { preserveNewline?: boolean; saveWith?: number; encoding?: string | null } = {},
  ): string {
    if (!(this.document instanceof HTML5.Document)) return super.innerHtml(options);

    let result = options.preserveNewline && this.isPrependNewline() ? "\n" : "";
    result += this.children.map((child) => child.toHtml(options)).join("");
    return result;
  }

  override writeTo(io: StringIO, ...options: unknown[]): void {
    if (!(this.document instanceof HTML5.Document)) return super.writeTo(io, ...options);

    const block =
      typeof options.at(-1) === "function"
        ? (options.pop() as (config: SaveOptions) => void)
        : undefined;
    const opts = (options[0] !== null && typeof options[0] === "object" ? options.shift() : {}) as {
      0?: string | null;
      1?: number;
      encoding?: string | null;
      saveWith?: number;
      indent?: number;
      indentText?: string;
      preserveNewline?: boolean;
    };
    let encoding = opts.encoding || opts[0];
    const saveOptions = opts.saveWith || opts[1] || SaveOptions.FORMAT;
    const indentTimes = opts.indent ?? 2;
    const indentString = (opts.indentText || " ").repeat(indentTimes);

    const config = new SaveOptions(Number(saveOptions));
    if (block) block(config);

    const configOptions = config.options;
    if ((configOptions & (SaveOptions.AS_XML | SaveOptions.AS_XHTML)) !== 0) {
      this.nativeWriteTo(io, encoding ?? null, indentString, configOptions);
    } else {
      const html = this.htmlStandardSerialize(
        opts.preserveNewline || false,
        (this.document as { parseNoscriptContentAsText?: boolean | null })
          .parseNoscriptContentAsText ?? null,
      );
      encoding ||= (this.document as { encoding?: string | null }).encoding || "UTF-8";
      io.write(
        encode(html, encoding, { fallback: (c) => `&#x${c.codePointAt(0)!.toString(16)};` }),
      );
    }
  }

  override fragment(tags: string): XmlDocumentFragment {
    if (!(this.document instanceof HTML5.Document)) return super.fragment(tags);

    return new HTML5.DocumentFragment(this.document, tags, this);
  }

  /** @internal */
  protected override addChildNodeAndReparentAttrs(node: Node): void {
    if (!(this.document instanceof HTML5.Document)) return super.addChildNodeAndReparentAttrs(node);

    this.addChildNode(node);
  }
}

include(Node, Searchable);

HTML5.Node = Node;
