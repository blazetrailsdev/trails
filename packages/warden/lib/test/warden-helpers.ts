import { Warden } from "../namespaces.js";
import type { Proxy } from "../proxy.js";

type Blk = (proxy: Proxy) => unknown;

/** @noRailsEquivalent PERMANENT */
export interface WardenHelpersHost {
  /** @internal */
  _assetPaths?: RegExp[];
  /** @internal */
  __onNextRequest?: Blk[];
  _onNextRequest(): Blk[];
}

export const WardenHelpers = {
  assetPaths(this: WardenHelpersHost): RegExp[] {
    return (this._assetPaths ??= [/^\/assets\//]);
  },

  setAssetPaths(this: WardenHelpersHost, ...vals: RegExp[]): void {
    this._assetPaths = vals;
  },

  onNextRequest(this: WardenHelpersHost, blk: Blk): Blk[] {
    const list = this._onNextRequest();
    list.push(blk);
    return list;
  },

  testResetBang(this: WardenHelpersHost): void {
    this._onNextRequest().length = 0;
  },

  /** @internal */
  _onNextRequest(this: Omit<WardenHelpersHost, "_onNextRequest">): Blk[] {
    this.__onNextRequest ??= [];
    return this.__onNextRequest;
  },
};
Warden.Test.WardenHelpers = WardenHelpers;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => WardenHelpers, null, "Warden::Test::WardenHelpers"]]);
