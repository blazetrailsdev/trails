import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./crass.js";
import * as m1 from "./crass/parser.js";
import * as m2 from "./crass/scanner.js";
import * as m3 from "./crass/token-scanner.js";
import * as m4 from "./crass/tokenizer.js";
import * as m5 from "./loofah.js";
import * as m6 from "./loofah/concerns.js";
import * as m7 from "./loofah/elements.js";
import * as m8 from "./loofah/helpers.js";
import * as m9 from "./loofah/html5/document-fragment.js";
import * as m10 from "./loofah/html5/document.js";
import * as m11 from "./loofah/html5/libxml2-workarounds.js";
import * as m12 from "./loofah/html5/safelist.js";
import * as m13 from "./loofah/html5/scrub.js";
import * as m14 from "./loofah/metahelpers.js";
import * as m15 from "./loofah/scrubber.js";
import * as m16 from "./loofah/scrubbers.js";
import * as m17 from "./loofah/xml/document-fragment.js";
import * as m18 from "./loofah/xml/document.js";
import * as m19 from "./rails-html-sanitizer.js";
import * as m20 from "./sanitizer.js";
import * as m21 from "./scrubbers.js";

defineConstants([
  [() => m0, "Crass", "Crass"],
  [() => m1, "Parser", "Crass::Parser"],
  [() => m2, "Scanner", "Crass::Scanner"],
  [() => m4, "Tokenizer", "Crass::Tokenizer"],
  [() => m3, "TokenScanner", "Crass::TokenScanner"],
  [() => m5, "Loofah", "Loofah"],
  [() => m7, "Elements", "Loofah::Elements"],
  [() => m8, "Helpers", "Loofah::Helpers"],
  [() => m8, "ClassMethods", "Loofah::Helpers::ActionView::ClassMethods"],
  [() => m8, "FullSanitizer", "Loofah::Helpers::ActionView::FullSanitizer"],
  [() => m8, "SafeListSanitizer", "Loofah::Helpers::ActionView::SafeListSanitizer"],
  [() => m10, "Document", "Loofah::HTML5::Document"],
  [() => m9, "DocumentFragment", "Loofah::HTML5::DocumentFragment"],
  [() => m12, "SafeList", "Loofah::HTML5::SafeList"],
  [() => m13, "Scrub", "Loofah::HTML5::Scrub"],
  [() => m6, "HtmlDocumentBehavior", "Loofah::HtmlDocumentBehavior"],
  [() => m6, "HtmlFragmentBehavior", "Loofah::HtmlFragmentBehavior"],
  [() => m11, "LibxmlWorkarounds", "Loofah::LibxmlWorkarounds"],
  [() => m14, "MetaHelpers", "Loofah::MetaHelpers"],
  [() => m6, "ScrubBehavior", "Loofah::ScrubBehavior"],
  [() => m15, "Scrubber", "Loofah::Scrubber"],
  [() => m15, "ScrubberNotFound", "Loofah::ScrubberNotFound"],
  [() => m16, "Scrubbers", "Loofah::Scrubbers"],
  [() => m16, "DoubleBreakpoint", "Loofah::Scrubbers::DoubleBreakpoint"],
  [() => m16, "Escape", "Loofah::Scrubbers::Escape"],
  [() => m16, "NewlineBlockElements", "Loofah::Scrubbers::NewlineBlockElements"],
  [() => m16, "NoFollow", "Loofah::Scrubbers::NoFollow"],
  [() => m16, "NoOpener", "Loofah::Scrubbers::NoOpener"],
  [() => m16, "NoReferrer", "Loofah::Scrubbers::NoReferrer"],
  [() => m16, "Prune", "Loofah::Scrubbers::Prune"],
  [() => m16, "Strip", "Loofah::Scrubbers::Strip"],
  [() => m16, "TargetBlank", "Loofah::Scrubbers::TargetBlank"],
  [() => m16, "Unprintable", "Loofah::Scrubbers::Unprintable"],
  [() => m16, "Whitewash", "Loofah::Scrubbers::Whitewash"],
  [() => m6, "TextBehavior", "Loofah::TextBehavior"],
  [() => m18, "Document", "Loofah::XML::Document"],
  [() => m17, "DocumentFragment", "Loofah::XML::DocumentFragment"],
  [() => m19, "ActionView", "RailsHtmlSanitizer::ActionView"],
  [() => m21, "PermitScrubber", "Trails::HTML::PermitScrubber"],
  [() => m20, "Sanitizer", "Trails::HTML::Sanitizer"],
  [() => m21, "TargetScrubber", "Trails::HTML::TargetScrubber"],
  [() => m21, "TextOnlyScrubber", "Trails::HTML::TextOnlyScrubber"],
  [() => m20, "HTML4FullSanitizer", "Trails::HTML4::FullSanitizer"],
  [() => m20, "HTML4LinkSanitizer", "Trails::HTML4::LinkSanitizer"],
  [() => m20, "HTML4SafeListSanitizer", "Trails::HTML4::SafeListSanitizer"],
  [() => m20, "VendorMethods", "Trails::HTML4::Sanitizer::VendorMethods"],
  [() => m20, "HTML5FullSanitizer", "Trails::HTML5::FullSanitizer"],
  [() => m20, "HTML5LinkSanitizer", "Trails::HTML5::LinkSanitizer"],
  [() => m20, "HTML5SafeListSanitizer", "Trails::HTML5::SafeListSanitizer"],
  [() => m20, "HTML5Sanitizer", "Trails::HTML5::Sanitizer"],
]);
