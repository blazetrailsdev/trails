import { OmniAuth } from "@blazetrails/omniauth";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { JSON } from "@blazetrails/ruby-compat/json";
import { RUBY_VERSION } from "@blazetrails/ruby-compat/ruby-platform";

/** @noRailsEquivalent PERMANENT */
export interface TelemetryHash {
  name: string;
  version: string;
  env: Record<string, string>;
}

/** @noRailsEquivalent PERMANENT */
export interface TelemetryHost {
  telemetry(): TelemetryHash;
  telemetryEncoded(): string;
  /** @internal */
  addTrailsVersion(telemetry: TelemetryHash): TelemetryHash;
}

export const Telemetry = {
  telemetry(this: TelemetryHost): TelemetryHash {
    const telemetry: TelemetryHash = {
      name: "omniauth-auth0",
      version: OmniAuth.Auth0.VERSION,
      env: {
        ruby: RUBY_VERSION,
      },
    };
    return this.addTrailsVersion(telemetry);
  },

  telemetryEncoded(this: TelemetryHost): string {
    return Base64.urlsafeEncode64(JSON.dump(this.telemetry()));
  },

  /**
   * @internal
   * @missingRailsCall loaded_specs — PERMANENT
   * @missingRailsCall respond_to? — PERMANENT
   * @missingRailsCall version — PERMANENT
   * @missingRailsCall to_s — PERMANENT
   */
  addTrailsVersion(telemetry: TelemetryHash): TelemetryHash {
    return telemetry;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Telemetry, null, "OmniAuth::Auth0::Telemetry"]]);
