import { HTML5, type Html5DocumentFragment } from "@blazetrails/nokogiri";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";

import { ScrubBehavior } from "./loofah/concerns.js";
import { Elements } from "./loofah/elements.js";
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
  Scrubber: typeof Scrubber;
  ScrubberNotFound: typeof ScrubberNotFound;
  Elements: typeof Elements;
  HTML5: { SafeList: typeof SafeList; Scrub: typeof Scrub };
  LibxmlWorkarounds: typeof LibxmlWorkarounds;
  MetaHelpers: typeof MetaHelpers;
  ScrubBehavior: typeof ScrubBehavior;
  Scrubbers: typeof Scrubbers;
  html4Fragment(string: string): Html5DocumentFragment;
  html5Fragment(string: string): Html5DocumentFragment;
  scrubHtml5Fragment(stringOrIo: string, method: unknown): Html5DocumentFragment;
  xmlFragment(tags: string | null): XmlDocumentFragment;
  scrubXmlFragment(stringOrIo: string, method: unknown): XmlDocumentFragment;
  removeExtraneousWhitespace(string: string): string;
  XML: { Document: typeof XmlDocument; DocumentFragment: typeof XmlDocumentFragment };
  Helpers?: typeof Helpers;
}

export const Loofah: LoofahModule = {
  Scrubber,
  ScrubberNotFound,
  Elements,
  HTML5: { SafeList, Scrub },
  LibxmlWorkarounds,
  MetaHelpers,
  ScrubBehavior,
  Scrubbers,
  XML: { Document: XmlDocument, DocumentFragment: XmlDocumentFragment },

  /** @missingRailsCall parse — CONVERGEABLE html-sanitizer-parser-concerns */
  html4Fragment(string: string): Html5DocumentFragment {
    return HTML5.DocumentFragment.parse(string);
  },

  html5Fragment(string: string): Html5DocumentFragment {
    return HTML5.DocumentFragment.parse(string);
  },

  scrubHtml5Fragment(stringOrIo: string, method: unknown): Html5DocumentFragment {
    return ScrubBehavior.Node.scrubBang.call(
      HTML5.DocumentFragment.parse(stringOrIo),
      method,
    ) as Html5DocumentFragment;
  },

  xmlFragment(tags: string | null): XmlDocumentFragment {
    return XmlDocumentFragment.parse(tags);
  },

  scrubXmlFragment(stringOrIo: string, method: unknown): XmlDocumentFragment {
    return ScrubBehavior.Node.scrubBang.call(
      Loofah.xmlFragment(stringOrIo) as unknown as Html5DocumentFragment,
      method,
    ) as Html5DocumentFragment;
  },

  removeExtraneousWhitespace(string: string): string {
    return string.replace(/\n\s*\n\s*\n/g, "\n\n");
  },
};

constSet(TopLevel, "Loofah", Loofah);
