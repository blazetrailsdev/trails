import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./crass/parser.js";
import * as m1 from "./crass/scanner.js";
import * as m2 from "./crass/token-scanner.js";
import * as m3 from "./crass/tokenizer.js";
import * as m4 from "./loofah/concerns.js";
import * as m5 from "./loofah/elements.js";
import * as m6 from "./loofah/helpers.js";
import * as m7 from "./loofah/html5/document-fragment.js";
import * as m8 from "./loofah/html5/document.js";
import * as m9 from "./loofah/html5/libxml2-workarounds.js";
import * as m10 from "./loofah/html5/safelist.js";
import * as m11 from "./loofah/html5/scrub.js";
import * as m12 from "./loofah/metahelpers.js";
import * as m13 from "./loofah/scrubber.js";
import * as m14 from "./loofah/scrubbers.js";
import * as m15 from "./loofah/xml/document-fragment.js";
import * as m16 from "./loofah/xml/document.js";
import * as m17 from "./sanitizer.js";
import * as m18 from "./scrubbers.js";

defineConstants([
  [() => m0, "Parser", "Crass::Parser"],
  [() => m1, "Scanner", "Crass::Scanner"],
  [() => m3, "Tokenizer", "Crass::Tokenizer"],
  [() => m2, "TokenScanner", "Crass::TokenScanner"],
  [() => m5, "Elements", "Loofah::Elements"],
  [() => m6, "Helpers", "Loofah::Helpers"],
  [() => m6, "ClassMethods", "Loofah::Helpers::ActionView::ClassMethods"],
  [() => m6, "FullSanitizer", "Loofah::Helpers::ActionView::FullSanitizer"],
  [() => m6, "SafeListSanitizer", "Loofah::Helpers::ActionView::SafeListSanitizer"],
  [() => m8, "Document", "Loofah::HTML5::Document"],
  [() => m7, "DocumentFragment", "Loofah::HTML5::DocumentFragment"],
  [() => m10, "SafeList", "Loofah::HTML5::SafeList"],
  [() => m11, "Scrub", "Loofah::HTML5::Scrub"],
  [() => m4, "HtmlDocumentBehavior", "Loofah::HtmlDocumentBehavior"],
  [() => m4, "HtmlFragmentBehavior", "Loofah::HtmlFragmentBehavior"],
  [() => m9, "LibxmlWorkarounds", "Loofah::LibxmlWorkarounds"],
  [() => m12, "MetaHelpers", "Loofah::MetaHelpers"],
  [() => m4, "ScrubBehavior", "Loofah::ScrubBehavior"],
  [() => m13, "Scrubber", "Loofah::Scrubber"],
  [() => m13, "ScrubberNotFound", "Loofah::ScrubberNotFound"],
  [() => m14, "Scrubbers", "Loofah::Scrubbers"],
  [() => m14, "DoubleBreakpoint", "Loofah::Scrubbers::DoubleBreakpoint"],
  [() => m14, "Escape", "Loofah::Scrubbers::Escape"],
  [() => m14, "NewlineBlockElements", "Loofah::Scrubbers::NewlineBlockElements"],
  [() => m14, "NoFollow", "Loofah::Scrubbers::NoFollow"],
  [() => m14, "NoOpener", "Loofah::Scrubbers::NoOpener"],
  [() => m14, "NoReferrer", "Loofah::Scrubbers::NoReferrer"],
  [() => m14, "Prune", "Loofah::Scrubbers::Prune"],
  [() => m14, "Strip", "Loofah::Scrubbers::Strip"],
  [() => m14, "TargetBlank", "Loofah::Scrubbers::TargetBlank"],
  [() => m14, "Unprintable", "Loofah::Scrubbers::Unprintable"],
  [() => m14, "Whitewash", "Loofah::Scrubbers::Whitewash"],
  [() => m4, "TextBehavior", "Loofah::TextBehavior"],
  [() => m16, "Document", "Loofah::XML::Document"],
  [() => m15, "DocumentFragment", "Loofah::XML::DocumentFragment"],
  [() => m18, "PermitScrubber", "Trails::HTML::PermitScrubber"],
  [() => m17, "Sanitizer", "Trails::HTML::Sanitizer"],
  [() => m18, "TargetScrubber", "Trails::HTML::TargetScrubber"],
  [() => m18, "TextOnlyScrubber", "Trails::HTML::TextOnlyScrubber"],
  [() => m17, "HTML4FullSanitizer", "Trails::HTML4::FullSanitizer"],
  [() => m17, "HTML4LinkSanitizer", "Trails::HTML4::LinkSanitizer"],
  [() => m17, "HTML4SafeListSanitizer", "Trails::HTML4::SafeListSanitizer"],
  [() => m17, "VendorMethods", "Trails::HTML4::Sanitizer::VendorMethods"],
  [() => m17, "HTML5FullSanitizer", "Trails::HTML5::FullSanitizer"],
  [() => m17, "HTML5LinkSanitizer", "Trails::HTML5::LinkSanitizer"],
  [() => m17, "HTML5SafeListSanitizer", "Trails::HTML5::SafeListSanitizer"],
  [() => m17, "HTML5Sanitizer", "Trails::HTML5::Sanitizer"],
]);
