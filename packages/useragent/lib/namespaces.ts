import type * as UserAgentGenerated from "./user-agent.js";
import type * as BaseGenerated from "./browsers/base.js";
import type * as ChromeGenerated from "./browsers/chrome.js";
import type * as EdgeGenerated from "./browsers/edge.js";
import type * as GeckoGenerated from "./browsers/gecko.js";
import type * as InternetExplorerGenerated from "./browsers/internet-explorer.js";
import type * as OperaGenerated from "./browsers/opera.js";
import type * as WebkitGenerated from "./browsers/webkit.js";
import type * as AppleCoreMediaGenerated from "./browsers/apple-core-media.js";
import type * as ITunesGenerated from "./browsers/itunes.js";
import type * as LibavformatGenerated from "./browsers/libavformat.js";
import type * as PlayStationGenerated from "./browsers/playstation.js";
import type * as PodcastAddictGenerated from "./browsers/podcast-addict.js";
import type * as VivaldiGenerated from "./browsers/vivaldi.js";
import type * as WechatBrowserGenerated from "./browsers/wechat-browser.js";
import type * as WindowsMediaPlayerGenerated from "./browsers/windows-media-player.js";

export const Browsers = { name: "UserAgent::Browsers" } as { name: string } & {
  Security: Readonly<Record<string, string>>;
  Base: typeof BaseGenerated.Base;
  Chrome: typeof ChromeGenerated.Chrome;
  Edge: typeof EdgeGenerated.Edge;
  Gecko: typeof GeckoGenerated.Gecko;
  InternetExplorer: typeof InternetExplorerGenerated.InternetExplorer;
  Opera: typeof OperaGenerated.Opera;
  Webkit: typeof WebkitGenerated.Webkit;
  AppleCoreMedia: typeof AppleCoreMediaGenerated.AppleCoreMedia;
  ITunes: typeof ITunesGenerated.ITunes;
  Libavformat: typeof LibavformatGenerated.Libavformat;
  PlayStation: typeof PlayStationGenerated.PlayStation;
  PodcastAddict: typeof PodcastAddictGenerated.PodcastAddict;
  Vivaldi: typeof VivaldiGenerated.Vivaldi;
  WechatBrowser: typeof WechatBrowserGenerated.WechatBrowser;
  WindowsMediaPlayer: typeof WindowsMediaPlayerGenerated.WindowsMediaPlayer;
};

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    UserAgent?: typeof UserAgentGenerated.UserAgent;
  }
}
