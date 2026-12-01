import { XML } from "@blazetrails/nokogiri";

import type { ScrubBehavior } from "../concerns.js";
import { Document } from "./document.js";

export class DocumentFragment extends XML.DocumentFragment {
  declare scrubBang: (typeof ScrubBehavior.Node)["scrubBang"];

  /** @missingRailsCall encoding — PERMANENT */
  static override parse(tags: string | null): DocumentFragment {
    const doc = new Document();
    return new this(doc, tags);
  }
}
