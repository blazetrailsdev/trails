import { XML, type Html5Node } from "@blazetrails/nokogiri";

import { ScrubBehavior } from "../concerns.js";

export class Document extends XML.Document {
  scrubBang(scrubber: unknown): this {
    return ScrubBehavior.Node.scrubBang(this as unknown as Html5Node, scrubber) as unknown as this;
  }
}
