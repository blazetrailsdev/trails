import { XML, type Html5Node } from "@blazetrails/nokogiri";

import { ScrubBehavior } from "../concerns.js";

export class Document extends XML.Document {
  scrubBang(scrubber: unknown): this {
    const resolved = ScrubBehavior.resolveScrubber(scrubber);
    const root = this.root;
    if (root) resolved.traverse(root as Html5Node);
    return this;
  }
}
