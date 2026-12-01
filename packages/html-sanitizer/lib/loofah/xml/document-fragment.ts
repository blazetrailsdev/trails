import { XML } from "@blazetrails/nokogiri";

import { Document } from "./document.js";

export class DocumentFragment extends XML.DocumentFragment {
  declare scrubBang: (scrubber: unknown) => this;

  /** @missingRailsCall encoding — PERMANENT */
  static override parse(tags: string | null): DocumentFragment {
    const doc = new Document();
    return new this(doc, tags);
  }
}
