import type { Extended } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export interface WardenNamespace
  extends
    Record<string, unknown>,
    Partial<Extended<typeof import("./test/warden-helpers.js").WardenHelpers>> {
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
  Test?: typeof Test;
  testModeBang?(): boolean;
  testResetBang?(): void;
}

export const Warden = { name: "Warden" } as WardenNamespace;
TopLevel.Warden = Warden;

export const Test: {
  WardenHelpers?: typeof import("./test/warden-helpers.js").WardenHelpers;
  Helpers?: typeof import("./test/helpers.js").Helpers;
  Mock?: typeof import("./test/mock.js").Mock;
} = {};
Warden.Test = Test;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Warden?: typeof Warden;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Test, null, "Warden::Test"]]);
