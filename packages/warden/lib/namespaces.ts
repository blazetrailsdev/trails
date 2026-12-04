import { TopLevel } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export interface WardenNamespace extends Record<string, unknown> {
  name: string;
  Strategies?: typeof import("./strategies.js").Strategies;
  Mixins?: typeof import("./mixins/common.js").Mixins;
  Manager?: {
    serializeIntoSession(...args: unknown[]): unknown;
    serializeFromSession(...args: unknown[]): unknown;
  };
}

export const Warden = { name: "Warden" } as WardenNamespace;
TopLevel.Warden = Warden;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Warden?: typeof Warden;
  }
}
