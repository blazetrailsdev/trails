import type { Base } from "./browsers/base.js";
import { Chrome } from "./browsers/chrome.js";
import { Edge } from "./browsers/edge.js";
import { Gecko } from "./browsers/gecko.js";
import { InternetExplorer } from "./browsers/internet-explorer.js";
import { Opera } from "./browsers/opera.js";
import { Webkit } from "./browsers/webkit.js";
import { WechatBrowser } from "./browsers/wechat-browser.js";
import { WindowsMediaPlayer } from "./browsers/windows-media-player.js";
import { ITunes } from "./browsers/itunes.js";
import { AppleCoreMedia } from "./browsers/apple-core-media.js";
import { Libavformat } from "./browsers/libavformat.js";
import { PlayStation } from "./browsers/playstation.js";
import { PodcastAddict } from "./browsers/podcast-addict.js";
import { Vivaldi } from "./browsers/vivaldi.js";

export type BrowserClass = { new (array: Base): Base; isExtend(agent: Base): unknown };

import { Browsers as BrowsersSeat } from "./namespaces.js";

export const Browsers = Object.defineProperties(
  BrowsersSeat,
  Object.getOwnPropertyDescriptors({
    Security: Object.freeze({
      N: "none",
      U: "strong",
      I: "weak",
    }),

    ALL: Object.freeze([
      Edge,
      InternetExplorer,
      Opera,
      WechatBrowser,
      Vivaldi,
      Chrome,
      ITunes,
      PlayStation,
      PodcastAddict,
      Webkit,
      Gecko,
      WindowsMediaPlayer,
      AppleCoreMedia,
      Libavformat,
    ]),

    all(): readonly BrowserClass[] {
      return Browsers.ALL;
    },

    extend(array: Base): Base {
      for (const extension of Browsers.all()) {
        const r = extension.isExtend(array);
        if (r != null && r !== false) return new extension(array);
      }
      return array;
    },
  }),
) as typeof BrowsersSeat & {
  Security: Readonly<Record<string, string>>;
  readonly ALL: readonly BrowserClass[];
  all(): readonly BrowserClass[];
  extend(array: Base): Base;
};
