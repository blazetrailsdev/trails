import { XML } from "@blazetrails/nokogiri";

import { Document } from "./document.js";

export class DocumentFragment extends XML.DocumentFragment {
  static override parse(tags: string | null): DocumentFragment {
    const doc = new Document();
    return new this(doc, tags);
  }
}
