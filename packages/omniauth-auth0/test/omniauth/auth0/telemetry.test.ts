import type {} from "@blazetrails/vitest-matchers";
import { OmniAuth } from "@blazetrails/omniauth";
import { extend } from "@blazetrails/ruby-compat/include";
import { RUBY_VERSION } from "@blazetrails/ruby-compat/ruby-platform";
import { describe, expect, it } from "vitest";
import { Telemetry } from "../../../lib/omniauth-auth0.js";
import type { TelemetryHost } from "../../../lib/omniauth/auth0/telemetry.js";
import "../../helper.js";

describe("OmniAuth::Auth0::Telemetry", () => {
  const testClass = class {} as unknown as TelemetryHost;
  extend(testClass, Telemetry);

  describe("telemetry", () => {
    it("should have the correct SDK name", () => {
      expect(testClass.telemetry()).toHaveKey("name");
      expect(testClass.telemetry().name).toEqual("omniauth-auth0");
    });

    it("should have the correct SDK version", () => {
      expect(testClass.telemetry()).toHaveKey("version");
      expect(testClass.telemetry().version).toEqual(OmniAuth.Auth0.VERSION);
    });

    it("should include the Ruby version", () => {
      expect(testClass.telemetry()).toHaveKey("env");
      expect(testClass.telemetry().env).toHaveKey("ruby");
      expect(testClass.telemetry().env.ruby).toEqual(RUBY_VERSION);
    });
  });
});
