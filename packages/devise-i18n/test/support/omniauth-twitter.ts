import { OmniAuth } from "@blazetrails/omniauth";
import type { StrategyHost } from "@blazetrails/omniauth/strategy.js";
import { constSet, include } from "@blazetrails/ruby-compat/include";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Twitter extends StrategyHost {}

export class Twitter {
  constructor(app: unknown) {
    this.app = app;
  }
}

include(Twitter, OmniAuth.Strategy);
constSet(OmniAuth.Strategies, "Twitter", Twitter);
