import { XML, type Html5Node } from "@blazetrails/nokogiri";

import { ScrubBehavior } from "../concerns.js";

export class Document extends XML.Document {
  /** @inlinedFrom Loofah::DocumentDecorator#initialize loofah/v2.25.3/lib/loofah/concerns.rb:126-130 */
  constructor(version: string | null = null, ..._rest: unknown[]) {
    super(version, ..._rest);
    this.decorators(XML.Node).push(ScrubBehavior.Node);
    this.decorators(XML.NodeSet).push(ScrubBehavior.NodeSet);
  }

  scrubBang(scrubber: unknown): this {
    const resolved = ScrubBehavior.resolveScrubber(scrubber);
    const root = this.root;
    if (root) resolved.traverse(root as Html5Node);
    return this;
  }
}
