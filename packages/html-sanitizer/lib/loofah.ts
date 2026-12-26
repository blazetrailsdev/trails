import { usesGumbo } from "@blazetrails/nokogiri";
import { TopLevel } from "@blazetrails/ruby-compat/object";

import {
  HtmlDocumentBehavior,
  HtmlFragmentBehavior,
  ScrubBehavior,
  TextBehavior,
} from "./loofah/concerns.js";
import { Elements } from "./loofah/elements.js";
import { Document as Html4Document } from "./loofah/html4/document.js";
import { DocumentFragment as Html4DocumentFragment } from "./loofah/html4/document-fragment.js";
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
  HTML4: { Document: typeof Html4Document; DocumentFragment: typeof Html4DocumentFragment };
  HTML: LoofahModule["HTML4"];
  HTML5: {
    SafeList: typeof SafeList;
    Scrub: typeof Scrub;
    Document: typeof Html5Document;
    DocumentFragment: typeof Html5DocumentFragment;
  };
  LibxmlWorkarounds: typeof LibxmlWorkarounds;
  MetaHelpers: typeof MetaHelpers;
  ScrubBehavior: typeof ScrubBehavior;
  TextBehavior: typeof TextBehavior;
  HtmlDocumentBehavior: typeof HtmlDocumentBehavior;
  HtmlFragmentBehavior: typeof HtmlFragmentBehavior;
  Scrubbers: typeof Scrubbers;
  html4Document(...args: Parameters<typeof Html4Document.parse>): Html4Document;
  html4Fragment(...args: Parameters<typeof Html4DocumentFragment.parse>): Html4DocumentFragment;
  scrubHtml4Document(stringOrIo: string, method: unknown): Html4Document;
  scrubHtml4Fragment(stringOrIo: string, method: unknown): Html4DocumentFragment;
  html5Document(...args: Parameters<typeof Html5Document.parse>): Html5Document;
  html5Fragment(...args: Parameters<typeof Html5DocumentFragment.parse>): Html5DocumentFragment;
  scrubHtml5Document(stringOrIo: string, method: unknown): Html5Document;
  scrubHtml5Fragment(stringOrIo: string, method: unknown): Html5DocumentFragment;
  document: LoofahModule["html4Document"];
  fragment: LoofahModule["html4Fragment"];
  scrubDocument: LoofahModule["scrubHtml4Document"];
  scrubFragment: LoofahModule["scrubHtml4Fragment"];
  xmlDocument(...args: Parameters<typeof XmlDocument.parse>): XmlDocument;
  xmlFragment(tags: string | null): XmlDocumentFragment;
  scrubXmlFragment(stringOrIo: string, method: unknown): XmlDocumentFragment;
  scrubXmlDocument(stringOrIo: string, method: unknown): XmlDocument;
  removeExtraneousWhitespace(string: string): string;
  XML: { Document: typeof XmlDocument; DocumentFragment: typeof XmlDocumentFragment };
  Helpers?: typeof Helpers;
}

const HTML4 = { Document: Html4Document, DocumentFragment: Html4DocumentFragment };

function html4Document(...args: Parameters<typeof Html4Document.parse>): Html4Document {
  return Loofah.HTML4.Document.parse(...args);
}

function html4Fragment(
  ...args: Parameters<typeof Html4DocumentFragment.parse>
): Html4DocumentFragment {
  return Loofah.HTML4.DocumentFragment.parse(...args);
}

function scrubHtml4Document(stringOrIo: string, method: unknown): Html4Document {
  return Loofah.HTML4.Document.parse(stringOrIo).scrubBang(method);
}

function scrubHtml4Fragment(stringOrIo: string, method: unknown): Html4DocumentFragment {
  return Loofah.HTML4.DocumentFragment.parse(stringOrIo).scrubBang(method);
}

export const Loofah: LoofahModule = {
  isHtml5Support(): boolean {
    return usesGumbo();
  },

  Scrubber,
  ScrubberNotFound,
  Elements,
  HTML4,
  HTML: HTML4,
  HTML5: { SafeList, Scrub, Document: Html5Document, DocumentFragment: Html5DocumentFragment },
  LibxmlWorkarounds,
  MetaHelpers,
  ScrubBehavior,
  TextBehavior,
  HtmlDocumentBehavior,
  HtmlFragmentBehavior,
  Scrubbers,
  XML: { Document: XmlDocument, DocumentFragment: XmlDocumentFragment },

  html4Document,
  html4Fragment,
  scrubHtml4Document,
  scrubHtml4Fragment,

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

  document: html4Document,
  fragment: html4Fragment,
  scrubDocument: scrubHtml4Document,
  scrubFragment: scrubHtml4Fragment,

  xmlDocument(...args: Parameters<typeof XmlDocument.parse>): XmlDocument {
    return Loofah.XML.Document.parse(...args);
  },

  xmlFragment(tags: string | null): XmlDocumentFragment {
    return XmlDocumentFragment.parse(tags);
  },

  scrubXmlFragment(stringOrIo: string, method: unknown): XmlDocumentFragment {
    return Loofah.xmlFragment(stringOrIo).scrubBang(method);
  },

  scrubXmlDocument(stringOrIo: string, method: unknown): XmlDocument {
    return Loofah.xmlDocument(stringOrIo).scrubBang(method);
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
