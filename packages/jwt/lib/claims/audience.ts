import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { InvalidAudError } from "../error.js";

export class Audience {
  private _expectedAudience: unknown;

  constructor({ expectedAudience }: { expectedAudience: unknown }) {
    this._expectedAudience = expectedAudience;
  }

  verifyBang({ context }: { context: { payload: unknown }; [arg: string]: unknown }): void {
    const aud = (context.payload as Record<string, unknown>)["aud"];
    const expected = rbFArray(this.expectedAudience);
    if (rbFArray(aud).filter((a) => expected.includes(a)).length === 0) {
      throw new InvalidAudError(
        `Invalid audience. Expected ${rbObjAsString(this.expectedAudience)}, received ${aud != null && aud !== false ? rbObjAsString(aud) : "<none>"}`,
      );
    }
  }

  /** @internal */
  private get expectedAudience(): unknown {
    return this._expectedAudience;
  }
}

JWTClaimsSeat.Audience = Audience;
