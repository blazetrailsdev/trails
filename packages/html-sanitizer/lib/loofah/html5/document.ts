import { HTML5, XML } from "@blazetrails/nokogiri";
import { include, type Included } from "@blazetrails/ruby-compat/include";

import { HtmlDocumentBehavior, ScrubBehavior } from "../concerns.js";

export class Document extends HTML5.Document {
  declare scrubBang: (scrubber: unknown) => this;
  declare serializeRoot: Included<typeof HtmlDocumentBehavior>["serializeRoot"];
  declare static parse: (...args: Parameters<typeof HTML5.Document.parse>) => Document;

  /** @inlinedFrom Loofah::DocumentDecorator#initialize loofah/v2.25.3/lib/loofah/concerns.rb:126-130 */
  constructor(...args: ConstructorParameters<typeof HTML5.Document>) {
    super(...args);
    this.decorators(XML.Node).push(ScrubBehavior.Node);
    this.decorators(XML.NodeSet).push(ScrubBehavior.NodeSet);
  }
}

include(Document, ScrubBehavior.Node);
include(Document, HtmlDocumentBehavior);
