import type * as UserAgentGenerated from "./user-agent.js";
import type * as BaseGenerated from "./browsers/base.js";
import type * as ChromeGenerated from "./browsers/chrome.js";
import type * as EdgeGenerated from "./browsers/edge.js";
import type * as GeckoGenerated from "./browsers/gecko.js";
import type * as InternetExplorerGenerated from "./browsers/internet-explorer.js";
import type * as OperaGenerated from "./browsers/opera.js";
import type * as WebkitGenerated from "./browsers/webkit.js";

export const Browsers = { name: "UserAgent::Browsers" } as { name: string } & {
  Security: Readonly<Record<string, string>>;
  Base: typeof BaseGenerated.Base;
  Chrome: typeof ChromeGenerated.Chrome;
  Edge: typeof EdgeGenerated.Edge;
  Gecko: typeof GeckoGenerated.Gecko;
  InternetExplorer: typeof InternetExplorerGenerated.InternetExplorer;
  Opera: typeof OperaGenerated.Opera;
  Webkit: typeof WebkitGenerated.Webkit;
};

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    UserAgent?: typeof UserAgentGenerated.UserAgent;
  }
}
