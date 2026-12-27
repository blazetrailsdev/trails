import type { DefaultTreeAdapterMap } from "parse5";
import type { StringIO } from "@blazetrails/ruby-compat/string-io";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";

import { HTML5 } from "../namespaces.js";
import type { DocumentFragment as XmlDocumentFragment } from "../xml/document-fragment.js";
import type { Attr } from "../xml/attr.js";
import { Node as XmlNode } from "../xml/node.js";
import { SaveOptions } from "../xml/node/save-options.js";

export interface Node extends XmlNode {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _node: DefaultTreeAdapterMap["childNode"];
  get name(): string;
  set name(newName: string);
  get attributeNodes(): Attr[];
  get nextSibling(): Node | null;
  get parent(): Node | null;
  set parent(parentNode: Node | XmlDocumentFragment);
  get(name: string): string | null;
}

export const Node = {
  /** @missingRailsArgs join — PERMANENT */
  innerHtml(
    this: Node,
    options: { preserveNewline?: boolean; saveWith?: number; encoding?: string | null } = {},
  ): string {
    if (!(this.document instanceof HTML5.Document))
      return rbCallSuper(this, Node.innerHtml, options) as string;

    let result = options.preserveNewline && this.isPrependNewline() ? "\n" : "";
    result += this.children.map((child) => child.toHtml(options)).join("");
    return result;
  },

  writeTo(
    this: Node,
    io: StringIO<string | Uint8Array>,
    ...options: unknown[]
  ): StringIO<string | Uint8Array> {
    if (!(this.document instanceof HTML5.Document)) {
      return rbCallSuper(this, Node.writeTo, io, ...options) as typeof io;
    }

    const block =
      typeof options.at(-1) === "function"
        ? (options.pop() as (config: SaveOptions) => void)
        : undefined;
    const opts = (options[0] !== null && typeof options[0] === "object" ? options.shift() : {}) as {
      0?: string | Encoding | null;
      1?: number;
      encoding?: string | Encoding | null;
      saveWith?: number;
      indent?: number | false;
      indentText?: string;
      preserveNewline?: boolean;
    };
    let encoding = opts.encoding || opts[0];
    const saveOptions = opts.saveWith ?? opts[1] ?? SaveOptions.FORMAT;
    const indentTimes = opts.indent != null && opts.indent !== false ? opts.indent : 2;
    const indentString = (opts.indentText || " ").repeat(indentTimes);

    const config = new SaveOptions(Number(saveOptions));
    if (block) block(config);

    encoding = encoding instanceof Encoding ? encoding.name : encoding;

    const configOptions = config.options;
    if ((configOptions & (SaveOptions.AS_XML | SaveOptions.AS_XHTML)) !== 0) {
      return this.nativeWriteTo(io, encoding ?? null, indentString, configOptions);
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
      return io;
    }
  },

  fragment(this: Node, tags: string): XmlDocumentFragment {
    if (!(this.document instanceof HTML5.Document))
      return rbCallSuper(this, Node.fragment, tags) as XmlDocumentFragment;

    return new HTML5.DocumentFragment(this.document, tags, this);
  },

  /** @internal */
  addChildNodeAndReparentAttrs(this: Node, node: Node): void {
    if (!(this.document instanceof HTML5.Document)) {
      rbCallSuper(this, Node.addChildNodeAndReparentAttrs, node);
      return;
    }

    this.addChildNode(node);
  },
};

prepend(XmlNode, Node);

HTML5.Node = Node;
