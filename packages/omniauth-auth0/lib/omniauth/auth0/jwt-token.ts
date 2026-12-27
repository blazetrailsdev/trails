import { Time } from "@blazetrails/date";
import { JWT } from "@blazetrails/jwt";
import { File } from "@blazetrails/ruby-compat/file";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";

export class JWTToken {
  readonly clientId: string;
  readonly domainUrl: string;
  readonly clientAssertionSigningKey: unknown;
  readonly clientAssertionSigningAlgorithm: string;

  constructor(
    clientId: string,
    domainUrl: string,
    clientAssertionSigningKey: unknown,
    clientAssertionSigningAlgorithm: string | null = null,
  ) {
    this.clientId = clientId;
    this.domainUrl = domainUrl;
    this.clientAssertionSigningKey = clientAssertionSigningKey;
    this.clientAssertionSigningAlgorithm = clientAssertionSigningAlgorithm ?? "RS256";
  }

  jwtToken(): string {
    return JWT.encode(
      this.jwtPayload(),
      this.clientAssertionSigningKey,
      this.clientAssertionSigningAlgorithm,
    );
  }

  /** @internal */
  private jwtPayload(): Record<string, unknown> {
    return {
      iss: this.clientId,
      sub: this.clientId,
      aud: File.join(this.domainUrl, "/oauth/token"),
      iat: Time.now().utc().toI(),
      exp: Time.now().utc().toI() + 60,
      jti: SecureRandom.uuid(),
    };
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => JWTToken, null, "OmniAuth::Auth0::JWTToken"]]);
