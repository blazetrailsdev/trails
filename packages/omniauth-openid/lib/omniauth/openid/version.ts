import { include } from "@blazetrails/ruby-compat/include";

export const Version = {
  VERSION: "2.0.2",

  /** @noRailsEquivalent PERMANENT */
  toString(): string {
    return Version.VERSION;
  },
};

export const OpenID = { Version, VERSION: Version.VERSION };
include(OpenID, Version);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => OpenID, null, "OmniAuth::OpenID"],
  [() => Version, null, "OmniAuth::OpenID::Version"],
]);
