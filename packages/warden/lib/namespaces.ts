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
  Test: {
    WardenHelpers?: typeof import("./test/warden-helpers.js").WardenHelpers;
    Helpers?: typeof import("./test/helpers.js").Helpers;
    Mock?: typeof import("./test/mock.js").Mock;
  };
  testModeBang?(): boolean;
  assetPaths?(): RegExp[];
  setAssetPaths?(...vals: RegExp[]): void;
  onNextRequest?(blk: (proxy: import("./proxy.js").Proxy) => unknown): unknown;
  testResetBang?(): void;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _onNextRequest?(): ((proxy: import("./proxy.js").Proxy) => unknown)[];
}

export const Warden = { name: "Warden", Test: {} } as WardenNamespace;
TopLevel.Warden = Warden;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Warden?: typeof Warden;
  }
}
