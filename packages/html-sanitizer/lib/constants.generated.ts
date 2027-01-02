import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./loofah/concerns.js";
import * as m1 from "./loofah/elements.js";
import * as m2 from "./loofah/helpers.js";
import * as m3 from "./loofah/html4/document-fragment.js";
import * as m4 from "./loofah/html4/document.js";
import * as m5 from "./loofah/html5/document-fragment.js";
import * as m6 from "./loofah/html5/document.js";
import * as m7 from "./loofah/html5/libxml2-workarounds.js";
import * as m8 from "./loofah/html5/safelist.js";
import * as m9 from "./loofah/html5/scrub.js";
import * as m10 from "./loofah/metahelpers.js";
import * as m11 from "./loofah/scrubber.js";
import * as m12 from "./loofah/scrubbers.js";
import * as m13 from "./loofah/xml/document-fragment.js";
import * as m14 from "./loofah/xml/document.js";
import * as m15 from "./sanitizer.js";
import * as m16 from "./scrubbers.js";

defineConstants([
  [() => m1, "Elements", "Loofah::Elements"],
  [() => m2, "Helpers", "Loofah::Helpers"],
  [() => m2, "ClassMethods", "Loofah::Helpers::ActionView::ClassMethods"],
  [() => m2, "FullSanitizer", "Loofah::Helpers::ActionView::FullSanitizer"],
  [() => m2, "SafeListSanitizer", "Loofah::Helpers::ActionView::SafeListSanitizer"],
  [() => m4, "Document", "Loofah::HTML4::Document"],
  [() => m3, "DocumentFragment", "Loofah::HTML4::DocumentFragment"],
  [() => m6, "Document", "Loofah::HTML5::Document"],
  [() => m5, "DocumentFragment", "Loofah::HTML5::DocumentFragment"],
  [() => m8, "SafeList", "Loofah::HTML5::SafeList"],
  [() => m9, "Scrub", "Loofah::HTML5::Scrub"],
  [() => m0, "HtmlDocumentBehavior", "Loofah::HtmlDocumentBehavior"],
  [() => m0, "HtmlFragmentBehavior", "Loofah::HtmlFragmentBehavior"],
  [() => m7, "LibxmlWorkarounds", "Loofah::LibxmlWorkarounds"],
  [() => m10, "MetaHelpers", "Loofah::MetaHelpers"],
  [() => m0, "ScrubBehavior", "Loofah::ScrubBehavior"],
  [() => m11, "Scrubber", "Loofah::Scrubber"],
  [() => m11, "ScrubberNotFound", "Loofah::ScrubberNotFound"],
  [() => m12, "Scrubbers", "Loofah::Scrubbers"],
  [() => m12, "DoubleBreakpoint", "Loofah::Scrubbers::DoubleBreakpoint"],
  [() => m12, "Escape", "Loofah::Scrubbers::Escape"],
  [() => m12, "NewlineBlockElements", "Loofah::Scrubbers::NewlineBlockElements"],
  [() => m12, "NoFollow", "Loofah::Scrubbers::NoFollow"],
  [() => m12, "NoOpener", "Loofah::Scrubbers::NoOpener"],
  [() => m12, "NoReferrer", "Loofah::Scrubbers::NoReferrer"],
  [() => m12, "Prune", "Loofah::Scrubbers::Prune"],
  [() => m12, "Strip", "Loofah::Scrubbers::Strip"],
  [() => m12, "TargetBlank", "Loofah::Scrubbers::TargetBlank"],
  [() => m12, "Unprintable", "Loofah::Scrubbers::Unprintable"],
  [() => m12, "Whitewash", "Loofah::Scrubbers::Whitewash"],
  [() => m0, "TextBehavior", "Loofah::TextBehavior"],
  [() => m14, "Document", "Loofah::XML::Document"],
  [() => m13, "DocumentFragment", "Loofah::XML::DocumentFragment"],
  [() => m15, "Concern", "Trails::HTML::Concern"],
  [() => m15, "Concern.ComposedSanitize", "Trails::HTML::Concern::ComposedSanitize"],
  [() => m15, "Concern.Parser", "Trails::HTML::Concern::Parser"],
  [() => m15, "Concern.Parser.HTML4", "Trails::HTML::Concern::Parser::HTML4"],
  [() => m15, "Concern.Parser.HTML5", "Trails::HTML::Concern::Parser::HTML5"],
  [() => m15, "Concern.Scrubber", "Trails::HTML::Concern::Scrubber"],
  [() => m15, "Concern.Scrubber.Full", "Trails::HTML::Concern::Scrubber::Full"],
  [() => m15, "Concern.Scrubber.Link", "Trails::HTML::Concern::Scrubber::Link"],
  [() => m15, "Concern.Scrubber.SafeList", "Trails::HTML::Concern::Scrubber::SafeList"],
  [() => m15, "Concern.Serializer", "Trails::HTML::Concern::Serializer"],
  [() => m15, "Concern.Serializer.UTF8Encode", "Trails::HTML::Concern::Serializer::UTF8Encode"],
  [() => m16, "PermitScrubber", "Trails::HTML::PermitScrubber"],
  [() => m15, "Sanitizer", "Trails::HTML::Sanitizer"],
  [() => m16, "TargetScrubber", "Trails::HTML::TargetScrubber"],
  [() => m16, "TextOnlyScrubber", "Trails::HTML::TextOnlyScrubber"],
  [() => m15, "HTML4FullSanitizer", "Trails::HTML4::FullSanitizer"],
  [() => m15, "HTML4LinkSanitizer", "Trails::HTML4::LinkSanitizer"],
  [() => m15, "HTML4SafeListSanitizer", "Trails::HTML4::SafeListSanitizer"],
  [() => m15, "VendorMethods", "Trails::HTML4::Sanitizer::VendorMethods"],
  [() => m15, "HTML5FullSanitizer", "Trails::HTML5::FullSanitizer"],
  [() => m15, "HTML5LinkSanitizer", "Trails::HTML5::LinkSanitizer"],
  [() => m15, "HTML5SafeListSanitizer", "Trails::HTML5::SafeListSanitizer"],
  [() => m15, "HTML5Sanitizer", "Trails::HTML5::Sanitizer"],
]);
