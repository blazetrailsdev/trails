import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./browsers.js";
import * as m1 from "./browsers/apple-core-media.js";
import * as m2 from "./browsers/base.js";
import * as m3 from "./browsers/chrome.js";
import * as m4 from "./browsers/edge.js";
import * as m5 from "./browsers/gecko.js";
import * as m6 from "./browsers/internet-explorer.js";
import * as m7 from "./browsers/itunes.js";
import * as m8 from "./browsers/libavformat.js";
import * as m9 from "./browsers/opera.js";
import * as m10 from "./browsers/playstation.js";
import * as m11 from "./browsers/podcast-addict.js";
import * as m12 from "./browsers/vivaldi.js";
import * as m13 from "./browsers/webkit.js";
import * as m14 from "./browsers/wechat-browser.js";
import * as m15 from "./browsers/windows-media-player.js";
import * as m16 from "./comparable.js";
import * as m17 from "./operating-systems.js";
import * as m18 from "./version.js";

defineConstants([
  [() => m0, "Browsers", "UserAgent::Browsers"],
  [() => m1, "AppleCoreMedia", "UserAgent::Browsers::AppleCoreMedia"],
  [() => m2, "Base", "UserAgent::Browsers::Base"],
  [() => m3, "Chrome", "UserAgent::Browsers::Chrome"],
  [() => m4, "Edge", "UserAgent::Browsers::Edge"],
  [() => m5, "Gecko", "UserAgent::Browsers::Gecko"],
  [() => m6, "InternetExplorer", "UserAgent::Browsers::InternetExplorer"],
  [() => m7, "ITunes", "UserAgent::Browsers::ITunes"],
  [() => m8, "Libavformat", "UserAgent::Browsers::Libavformat"],
  [() => m9, "Opera", "UserAgent::Browsers::Opera"],
  [() => m10, "PlayStation", "UserAgent::Browsers::PlayStation"],
  [() => m11, "PodcastAddict", "UserAgent::Browsers::PodcastAddict"],
  [() => m12, "Vivaldi", "UserAgent::Browsers::Vivaldi"],
  [() => m13, "Webkit", "UserAgent::Browsers::Webkit"],
  [() => m14, "WechatBrowser", "UserAgent::Browsers::WechatBrowser"],
  [() => m15, "WindowsMediaPlayer", "UserAgent::Browsers::WindowsMediaPlayer"],
  [() => m16, "Comparable", "UserAgent::Comparable"],
  [() => m17, "OperatingSystems", "UserAgent::OperatingSystems"],
  [() => m18, "Version", "UserAgent::Version"],
]);
