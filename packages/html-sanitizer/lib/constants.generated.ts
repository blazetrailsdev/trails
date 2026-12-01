import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./crass/parser.js";
import * as m1 from "./crass/scanner.js";
import * as m2 from "./crass/token-scanner.js";
import * as m3 from "./crass/tokenizer.js";
import * as m4 from "./loofah/concerns.js";
import * as m5 from "./loofah/elements.js";
import * as m6 from "./loofah/html5/libxml2-workarounds.js";
import * as m7 from "./loofah/html5/safelist.js";
import * as m8 from "./loofah/html5/scrub.js";
import * as m9 from "./loofah/metahelpers.js";
import * as m10 from "./loofah/scrubber.js";
import * as m11 from "./loofah/scrubbers.js";
import * as m12 from "./sanitizer.js";
import * as m13 from "./scrubbers.js";

defineConstants([
  [() => m0, "Parser", "Crass::Parser"],
  [() => m1, "Scanner", "Crass::Scanner"],
  [() => m3, "Tokenizer", "Crass::Tokenizer"],
  [() => m2, "TokenScanner", "Crass::TokenScanner"],
  [() => m5, "Elements", "Loofah::Elements"],
  [() => m7, "SafeList", "Loofah::HTML5::SafeList"],
  [() => m8, "Scrub", "Loofah::HTML5::Scrub"],
  [() => m6, "LibxmlWorkarounds", "Loofah::LibxmlWorkarounds"],
  [() => m9, "MetaHelpers", "Loofah::MetaHelpers"],
  [() => m4, "ScrubBehavior", "Loofah::ScrubBehavior"],
  [() => m10, "Scrubber", "Loofah::Scrubber"],
  [() => m10, "ScrubberNotFound", "Loofah::ScrubberNotFound"],
  [() => m11, "Scrubbers", "Loofah::Scrubbers"],
  [() => m11, "DoubleBreakpoint", "Loofah::Scrubbers::DoubleBreakpoint"],
  [() => m11, "Escape", "Loofah::Scrubbers::Escape"],
  [() => m11, "NewlineBlockElements", "Loofah::Scrubbers::NewlineBlockElements"],
  [() => m11, "NoFollow", "Loofah::Scrubbers::NoFollow"],
  [() => m11, "NoOpener", "Loofah::Scrubbers::NoOpener"],
  [() => m11, "NoReferrer", "Loofah::Scrubbers::NoReferrer"],
  [() => m11, "Prune", "Loofah::Scrubbers::Prune"],
  [() => m11, "Strip", "Loofah::Scrubbers::Strip"],
  [() => m11, "TargetBlank", "Loofah::Scrubbers::TargetBlank"],
  [() => m11, "Unprintable", "Loofah::Scrubbers::Unprintable"],
  [() => m11, "Whitewash", "Loofah::Scrubbers::Whitewash"],
  [() => m13, "PermitScrubber", "Trails::HTML::PermitScrubber"],
  [() => m12, "Sanitizer", "Trails::HTML::Sanitizer"],
  [() => m13, "TargetScrubber", "Trails::HTML::TargetScrubber"],
  [() => m13, "TextOnlyScrubber", "Trails::HTML::TextOnlyScrubber"],
  [() => m12, "HTML4FullSanitizer", "Trails::HTML4::FullSanitizer"],
  [() => m12, "HTML4LinkSanitizer", "Trails::HTML4::LinkSanitizer"],
  [() => m12, "HTML4SafeListSanitizer", "Trails::HTML4::SafeListSanitizer"],
  [() => m12, "VendorMethods", "Trails::HTML4::Sanitizer::VendorMethods"],
  [() => m12, "HTML5FullSanitizer", "Trails::HTML5::FullSanitizer"],
  [() => m12, "HTML5LinkSanitizer", "Trails::HTML5::LinkSanitizer"],
  [() => m12, "HTML5SafeListSanitizer", "Trails::HTML5::SafeListSanitizer"],
  [() => m12, "HTML5Sanitizer", "Trails::HTML5::Sanitizer"],
]);
