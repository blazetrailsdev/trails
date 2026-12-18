import { include } from "@blazetrails/ruby-compat/include";
import { KeyStore } from "./key-store.js";
import "./omniauth.js";
import { ClassMethods } from "./strategy/class-methods.js";
import { Fetchers } from "./strategy/fetchers.js";
import { Hosts } from "./strategy/hosts.js";
import { Paths } from "./strategy/paths.js";
import { SignIns } from "./strategy/sign-ins.js";
import { TestMode } from "./strategy/test-mode.js";

export class Options extends KeyStore {}

export const Strategy = {
  get ClassMethods(): typeof ClassMethods {
    return ClassMethods;
  },

  get Fetchers(): typeof Fetchers {
    return Fetchers;
  },

  get Hosts(): typeof Hosts {
    return Hosts;
  },

  get Paths(): typeof Paths {
    return Paths;
  },

  get SignIns(): typeof SignIns {
    return SignIns;
  },

  get TestMode(): typeof TestMode {
    return TestMode;
  },

  get Options(): typeof Options {
    return Options;
  },
};

include(Strategy, Fetchers);
include(Strategy, Hosts);
include(Strategy, Paths);
include(Strategy, SignIns);
include(Strategy, TestMode);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Strategy, null, "OmniAuth::Strategy"],
  [() => Options, null, "OmniAuth::Strategy::Options"],
]);
