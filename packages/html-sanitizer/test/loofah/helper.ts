import "../../../nokogiri/test/support/setup-extension.js";
import "../../lib/constants.generated.js";
import { Loofah } from "../../lib/loofah.js";

export const LOOFAH_HTML_DOCUMENT_CLASSES = Loofah.isHtml5Support()
  ? [Loofah.HTML4.Document, Loofah.HTML5.Document]
  : [Loofah.HTML4.Document];

export const LOOFAH_HTML_DOCUMENT_FRAGMENT_CLASSES = Loofah.isHtml5Support()
  ? [Loofah.HTML4.DocumentFragment, Loofah.HTML5.DocumentFragment]
  : [Loofah.HTML4.DocumentFragment];
