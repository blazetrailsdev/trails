import { TopLevel } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export interface WardenNamespace extends Record<string, unknown> {
  name: string;
  Strategies?: typeof import("./strategies.js").Strategies;
  Mixins?: typeof import("./mixins/common.js").Mixins;
  Config?: typeof import("./config.js").Config;
  Hooks?: typeof import("./hooks.js").Hooks;
  SessionSerializer?: typeof import("./session-serializer.js").SessionSerializer;
  Manager?: typeof import("./manager.js").Manager;
  Proxy?: typeof import("./proxy.js").Proxy;
  UserNotSet?: typeof import("./proxy.js").UserNotSet;
  NotAuthenticated?: typeof import("./warden.js").NotAuthenticated;
  assetPaths?(): RegExp[];
}

export const Warden = { name: "Warden" } as WardenNamespace;
TopLevel.Warden = Warden;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Warden?: typeof Warden;
  }
}
