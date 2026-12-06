import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./browsers.js";
import * as m1 from "./browsers/base.js";
import * as m2 from "./browsers/chrome.js";
import * as m3 from "./browsers/edge.js";
import * as m4 from "./browsers/gecko.js";
import * as m5 from "./browsers/internet-explorer.js";
import * as m6 from "./browsers/opera.js";
import * as m7 from "./browsers/webkit.js";
import * as m8 from "./comparable.js";
import * as m9 from "./operating-systems.js";
import * as m10 from "./version.js";

defineConstants([
  [() => m0, "Browsers", "UserAgent::Browsers"],
  [() => m1, "Base", "UserAgent::Browsers::Base"],
  [() => m2, "Chrome", "UserAgent::Browsers::Chrome"],
  [() => m3, "Edge", "UserAgent::Browsers::Edge"],
  [() => m4, "Gecko", "UserAgent::Browsers::Gecko"],
  [() => m5, "InternetExplorer", "UserAgent::Browsers::InternetExplorer"],
  [() => m6, "Opera", "UserAgent::Browsers::Opera"],
  [() => m7, "Webkit", "UserAgent::Browsers::Webkit"],
  [() => m8, "Comparable", "UserAgent::Comparable"],
  [() => m9, "OperatingSystems", "UserAgent::OperatingSystems"],
  [() => m10, "Version", "UserAgent::Version"],
]);
