import { extend } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { Telemetry } from "../../../lib/omniauth-auth0.js";
import type { TelemetryHost } from "../../../lib/omniauth/auth0/telemetry.js";

describe("OmniAuth::Auth0::Telemetry", () => {
  it("encodes the name, the version and the Ruby version, and no Rails version", () => {
    const host = {} as TelemetryHost;
    extend(host, Telemetry);
    const encoded = host.telemetryEncoded();
    expect(encoded).toMatch(/^[\w-]+=*$/);
    expect(Buffer.from(encoded, "base64url").toString()).toBe(
      '{"name":"omniauth-auth0","version":"3.2.0","env":{"ruby":"3.3.11"}}',
    );
  });
});
