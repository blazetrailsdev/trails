import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./loofah/concerns.js";
import * as m1 from "./loofah/elements.js";
import * as m2 from "./loofah/helpers.js";
import * as m3 from "./loofah/html5/document-fragment.js";
import * as m4 from "./loofah/html5/document.js";
import * as m5 from "./loofah/html5/libxml2-workarounds.js";
import * as m6 from "./loofah/html5/safelist.js";
import * as m7 from "./loofah/html5/scrub.js";
import * as m8 from "./loofah/metahelpers.js";
import * as m9 from "./loofah/scrubber.js";
import * as m10 from "./loofah/scrubbers.js";
import * as m11 from "./loofah/xml/document-fragment.js";
import * as m12 from "./loofah/xml/document.js";
import * as m13 from "./sanitizer.js";
import * as m14 from "./scrubbers.js";

defineConstants([
  [() => m1, "Elements", "Loofah::Elements"],
  [() => m2, "Helpers", "Loofah::Helpers"],
  [() => m2, "ClassMethods", "Loofah::Helpers::ActionView::ClassMethods"],
  [() => m2, "FullSanitizer", "Loofah::Helpers::ActionView::FullSanitizer"],
  [() => m2, "SafeListSanitizer", "Loofah::Helpers::ActionView::SafeListSanitizer"],
  [() => m4, "Document", "Loofah::HTML5::Document"],
  [() => m3, "DocumentFragment", "Loofah::HTML5::DocumentFragment"],
  [() => m6, "SafeList", "Loofah::HTML5::SafeList"],
  [() => m7, "Scrub", "Loofah::HTML5::Scrub"],
  [() => m0, "HtmlDocumentBehavior", "Loofah::HtmlDocumentBehavior"],
  [() => m0, "HtmlFragmentBehavior", "Loofah::HtmlFragmentBehavior"],
  [() => m5, "LibxmlWorkarounds", "Loofah::LibxmlWorkarounds"],
  [() => m8, "MetaHelpers", "Loofah::MetaHelpers"],
  [() => m0, "ScrubBehavior", "Loofah::ScrubBehavior"],
  [() => m9, "Scrubber", "Loofah::Scrubber"],
  [() => m9, "ScrubberNotFound", "Loofah::ScrubberNotFound"],
  [() => m10, "Scrubbers", "Loofah::Scrubbers"],
  [() => m10, "DoubleBreakpoint", "Loofah::Scrubbers::DoubleBreakpoint"],
  [() => m10, "Escape", "Loofah::Scrubbers::Escape"],
  [() => m10, "NewlineBlockElements", "Loofah::Scrubbers::NewlineBlockElements"],
  [() => m10, "NoFollow", "Loofah::Scrubbers::NoFollow"],
  [() => m10, "NoOpener", "Loofah::Scrubbers::NoOpener"],
  [() => m10, "NoReferrer", "Loofah::Scrubbers::NoReferrer"],
  [() => m10, "Prune", "Loofah::Scrubbers::Prune"],
  [() => m10, "Strip", "Loofah::Scrubbers::Strip"],
  [() => m10, "TargetBlank", "Loofah::Scrubbers::TargetBlank"],
  [() => m10, "Unprintable", "Loofah::Scrubbers::Unprintable"],
  [() => m10, "Whitewash", "Loofah::Scrubbers::Whitewash"],
  [() => m0, "TextBehavior", "Loofah::TextBehavior"],
  [() => m12, "Document", "Loofah::XML::Document"],
  [() => m11, "DocumentFragment", "Loofah::XML::DocumentFragment"],
  [() => m14, "PermitScrubber", "Trails::HTML::PermitScrubber"],
  [() => m13, "Sanitizer", "Trails::HTML::Sanitizer"],
  [() => m14, "TargetScrubber", "Trails::HTML::TargetScrubber"],
  [() => m14, "TextOnlyScrubber", "Trails::HTML::TextOnlyScrubber"],
  [() => m13, "HTML4FullSanitizer", "Trails::HTML4::FullSanitizer"],
  [() => m13, "HTML4LinkSanitizer", "Trails::HTML4::LinkSanitizer"],
  [() => m13, "HTML4SafeListSanitizer", "Trails::HTML4::SafeListSanitizer"],
  [() => m13, "VendorMethods", "Trails::HTML4::Sanitizer::VendorMethods"],
  [() => m13, "HTML5FullSanitizer", "Trails::HTML5::FullSanitizer"],
  [() => m13, "HTML5LinkSanitizer", "Trails::HTML5::LinkSanitizer"],
  [() => m13, "HTML5SafeListSanitizer", "Trails::HTML5::SafeListSanitizer"],
  [() => m13, "HTML5Sanitizer", "Trails::HTML5::Sanitizer"],
]);
