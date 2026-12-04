import { HTML5, XML } from "@blazetrails/nokogiri";
import { include, type Included } from "@blazetrails/ruby-compat/include";

import { HtmlDocumentBehavior, ScrubBehavior, TextBehavior } from "../concerns.js";
import type { TextBehaviorOptions } from "../concerns.js";

export class Document extends HTML5.Document {
  declare scrubBang: (scrubber: unknown) => this;
  declare text: (options?: TextBehaviorOptions) => string;
  declare innerText: (options?: TextBehaviorOptions) => string;
  declare toStr: (options?: TextBehaviorOptions) => string;
  declare toText: (options?: TextBehaviorOptions) => string;
  declare serializeRoot: Included<typeof HtmlDocumentBehavior>["serializeRoot"];
  declare static parse: (...args: Parameters<typeof HTML5.Document.parse>) => Document;
  /** @internal */
  declare static removeCommentsBeforeHtmlElement: (typeof HtmlDocumentBehavior.ClassMethods)["removeCommentsBeforeHtmlElement"];

  /** @inlinedFrom Loofah::DocumentDecorator#initialize loofah/v2.25.3/lib/loofah/concerns.rb:126-130 */
  constructor(...args: ConstructorParameters<typeof HTML5.Document>) {
    super(...args);
    this.decorators(XML.Node).push(ScrubBehavior.Node);
    this.decorators(XML.NodeSet).push(ScrubBehavior.NodeSet);
  }
}

include(Document, ScrubBehavior.Node);
include(Document, TextBehavior);
include(Document, HtmlDocumentBehavior);
