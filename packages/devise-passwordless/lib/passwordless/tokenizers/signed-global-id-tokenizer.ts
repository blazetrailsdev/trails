import "@blazetrails/trailties/trailties/global-id";
import type { Duration } from "@blazetrails/activesupport";
import { GlobalID, type SignedGlobalID, type SignedGlobalIDOptions } from "@blazetrails/globalid";
import { Devise } from "../../namespaces.js";
import { ExpiredTokenError, InvalidTokenError } from "../../passwordless.js";

interface Resource {
  toSgid(options: SignedGlobalIDOptions): SignedGlobalID;
}

export class SignedGlobalIDTokenizer {
  static encode(
    resource: object,
    {
      expiresIn = null,
      expiresAt = null,
    }: { expiresIn?: Duration | null; expiresAt?: Temporal.Instant | null } = {},
  ): string {
    if (expiresAt != null) {
      return (resource as Resource).toSgid({ expiresAt: expiresAt, for: "login" }).toString();
    } else {
      return (resource as Resource)
        .toSgid({
          expiresIn: (
            expiresIn ??
            (resource.constructor as unknown as { passwordlessLoginWithin: Duration })
              .passwordlessLoginWithin
          ).toI(),
          for: "login",
        })
        .toString();
    }
  }

  static async decode(
    token: string | null,
    resourceClass: unknown,
  ): Promise<[object, Record<string, unknown>]> {
    const resource = (await GlobalID.Locator.locateSigned(token!, { for: "login" })) as object;
    if (resource == null) throw new ExpiredTokenError();
    if (resource.constructor !== resourceClass) throw new InvalidTokenError();
    return [resource, {}];
  }
}

Devise.Passwordless.SignedGlobalIDTokenizer = SignedGlobalIDTokenizer;
