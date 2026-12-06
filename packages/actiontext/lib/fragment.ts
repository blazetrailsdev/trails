import { delegate } from "@blazetrails/activesupport";
import { XML, type Html5DocumentFragment, type Html5Node } from "@blazetrails/nokogiri";
import { toS } from "@blazetrails/ruby-compat/object";
import { ActionText } from "./action-text.js";
import { HtmlConversion } from "./html-conversion.js";
import { PlainTextConversion } from "./plain-text-conversion.js";

export class Fragment {
  declare deconstruct: () => Html5Node[];

  static wrap(fragmentOrHtml: unknown): Fragment {
    if (fragmentOrHtml instanceof this) {
      return fragmentOrHtml;
    } else if (fragmentOrHtml instanceof XML.DocumentFragment) {
      return new this(fragmentOrHtml as unknown as Html5DocumentFragment);
    } else {
      return this.fromHtml(fragmentOrHtml);
    }
  }

  /** @missingRailsName strip — PERMANENT */
  static fromHtml(html: unknown): Fragment {
    return new this(HtmlConversion.fragmentForHtml(toS(html).trim()));
  }

  readonly source: Html5DocumentFragment;
  /** @internal */
  protected plainText: string | null = null;
  /** @internal */
  protected html: string | null = null;

  constructor(source: Html5DocumentFragment) {
    this.source = source;
  }

  findAll(selector: string) {
    return this.source.css(selector);
  }

  async update(block: (source: Html5DocumentFragment) => unknown): Promise<Fragment> {
    const source = this.source.dup();
    await block(source);
    return new (this.constructor as typeof Fragment)(source);
  }

  replace(selector: string, block: (node: Html5Node) => unknown): Promise<Fragment> {
    return this.update(async (source) => {
      for (const node of source.css(selector).toA()) {
        const replacementNode = await block(node);
        if (!node.equals(replacementNode)) node.replace(String(replacementNode));
      }
    });
  }

  toPlainText(): string {
    return (this.plainText ??= PlainTextConversion.nodeToPlainText(this.source));
  }

  toHtml(): string {
    return (this.html ??= HtmlConversion.nodeToHtml(this.source));
  }

  toString(): string {
    return this.toHtml();
  }
}

delegate.call(Fragment.prototype, "deconstruct", { to: "source.elements" });

ActionText.Fragment = Fragment;
