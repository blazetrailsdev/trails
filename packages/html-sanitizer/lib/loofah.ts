import { usesGumbo } from "@blazetrails/nokogiri";
import { TopLevel } from "@blazetrails/ruby-compat/object";

import {
  HtmlDocumentBehavior,
  HtmlFragmentBehavior,
  ScrubBehavior,
  TextBehavior,
} from "./loofah/concerns.js";
import { Elements } from "./loofah/elements.js";
import { Document as Html5Document } from "./loofah/html5/document.js";
import { DocumentFragment as Html5DocumentFragment } from "./loofah/html5/document-fragment.js";
import { LibxmlWorkarounds } from "./loofah/html5/libxml2-workarounds.js";
import { SafeList } from "./loofah/html5/safelist.js";
import { Scrub } from "./loofah/html5/scrub.js";
import { MetaHelpers } from "./loofah/metahelpers.js";
import { Scrubber, ScrubberNotFound } from "./loofah/scrubber.js";
import { Scrubbers } from "./loofah/scrubbers.js";
import type { Helpers } from "./loofah/helpers.js";
import { Document as XmlDocument } from "./loofah/xml/document.js";
import { DocumentFragment as XmlDocumentFragment } from "./loofah/xml/document-fragment.js";
interface LoofahModule {
  isHtml5Support(): boolean;
  Scrubber: typeof Scrubber;
  ScrubberNotFound: typeof ScrubberNotFound;
  Elements: typeof Elements;
  HTML5: {
    SafeList: typeof SafeList;
    Scrub: typeof Scrub;
    Document: typeof Html5Document;
    DocumentFragment: typeof Html5DocumentFragment;
  };
  LibxmlWorkarounds: typeof LibxmlWorkarounds;
  MetaHelpers: typeof MetaHelpers;
  ScrubBehavior: typeof ScrubBehavior;
  HtmlDocumentBehavior: typeof HtmlDocumentBehavior;
  HtmlFragmentBehavior: typeof HtmlFragmentBehavior;
  TextBehavior: typeof TextBehavior;
  Scrubbers: typeof Scrubbers;
  html4Fragment(string: string): Html5DocumentFragment;
  html5Document(...args: Parameters<typeof Html5Document.parse>): Html5Document;
  html5Fragment(...args: Parameters<typeof Html5DocumentFragment.parse>): Html5DocumentFragment;
  scrubHtml5Document(stringOrIo: string, method: unknown): Html5Document;
  scrubHtml5Fragment(stringOrIo: string, method: unknown): Html5DocumentFragment;
  xmlFragment(tags: string | null): XmlDocumentFragment;
  scrubXmlFragment(stringOrIo: string, method: unknown): XmlDocumentFragment;
  removeExtraneousWhitespace(string: string): string;
  XML: { Document: typeof XmlDocument; DocumentFragment: typeof XmlDocumentFragment };
  Helpers?: typeof Helpers;
}

export const Loofah: LoofahModule = {
  isHtml5Support(): boolean {
    return usesGumbo();
  },

  Scrubber,
  ScrubberNotFound,
  Elements,
  HTML5: { SafeList, Scrub, Document: Html5Document, DocumentFragment: Html5DocumentFragment },
  LibxmlWorkarounds,
  MetaHelpers,
  ScrubBehavior,
  HtmlDocumentBehavior,
  HtmlFragmentBehavior,
  TextBehavior,
  Scrubbers,
  XML: { Document: XmlDocument, DocumentFragment: XmlDocumentFragment },

  /** @missingRailsCall parse — CONVERGEABLE html-sanitizer-parser-concerns */
  html4Fragment(string: string): Html5DocumentFragment {
    return Loofah.HTML5.DocumentFragment.parse(string);
  },

  html5Document(...args: Parameters<typeof Html5Document.parse>): Html5Document {
    return Loofah.HTML5.Document.parse(...args);
  },

  html5Fragment(...args: Parameters<typeof Html5DocumentFragment.parse>): Html5DocumentFragment {
    return Loofah.HTML5.DocumentFragment.parse(...args);
  },

  scrubHtml5Document(stringOrIo: string, method: unknown): Html5Document {
    return Loofah.HTML5.Document.parse(stringOrIo).scrubBang(method);
  },

  scrubHtml5Fragment(stringOrIo: string, method: unknown): Html5DocumentFragment {
    return Loofah.HTML5.DocumentFragment.parse(stringOrIo).scrubBang(method);
  },

  xmlFragment(tags: string | null): XmlDocumentFragment {
    return XmlDocumentFragment.parse(tags);
  },

  scrubXmlFragment(stringOrIo: string, method: unknown): XmlDocumentFragment {
    return Loofah.xmlFragment(stringOrIo).scrubBang(method);
  },

  removeExtraneousWhitespace(string: string): string {
    return string.replace(/\n\s*\n\s*\n/g, "\n\n");
  },
};

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Loofah?: typeof Loofah;
  }
}

TopLevel.Loofah = Loofah;
