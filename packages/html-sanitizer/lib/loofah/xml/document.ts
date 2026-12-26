import { XML } from "@blazetrails/nokogiri";
import { include } from "@blazetrails/ruby-compat/include";

import { ScrubBehavior } from "../concerns.js";

export class Document extends XML.Document {
  declare scrubBang: (scrubber: unknown) => this;
  declare static parse: (...args: Parameters<typeof XML.Document.parse>) => Document;

  /** @inlinedFrom Loofah::DocumentDecorator#initialize loofah/v2.25.3/lib/loofah/concerns.rb:126-130 */
  constructor(version: string | null = null, ..._rest: unknown[]) {
    super(version, ..._rest);
    this.decorators(XML.Node).push(ScrubBehavior.Node);
    this.decorators(XML.NodeSet).push(ScrubBehavior.NodeSet);
  }
}

include(Document, ScrubBehavior.Node);
