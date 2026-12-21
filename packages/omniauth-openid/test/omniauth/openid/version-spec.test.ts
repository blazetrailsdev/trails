import { Version as GemVersion } from "@blazetrails/ruby-compat/gem/version";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { OpenID, Version } from "../../../lib/omniauth/openid/version.js";

describe("OmniAuth::OpenID::Version", () => {
  it("is greater than 1.0.0", () => {
    expect(new GemVersion(String(Version)).compare(new GemVersion("1.0.0"))! >= 0).toBe(true);
  });

  it("includes into parent namespace", () => {
    expect(rbModAncestors(OpenID)).toContain(Version);
  });

  it("has VERSION in parent namespace", () => {
    expect(OpenID.VERSION).toEqual(OpenID.Version.VERSION);
  });
});
