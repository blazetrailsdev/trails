import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { InvalidCritError } from "../error.js";

export class Crit {
  private _expectedCrits: unknown[];

  constructor({ expectedCrits }: { expectedCrits: unknown }) {
    this._expectedCrits = rbFArray(expectedCrits);
  }

  verifyBang({ context }: { context: { header: unknown }; [arg: string]: unknown }): null {
    const header = context.header as Record<string, unknown>;
    if (header["crit"] == null || header["crit"] === false) {
      throw new InvalidCritError("Crit header missing");
    }
    if (!Array.isArray(header["crit"]))
      throw new InvalidCritError("Crit header should be an array");

    const crit = header["crit"] as unknown[];
    const missing = this.expectedCrits.filter((c) => !crit.includes(c));
    if (missing.length > 0) {
      throw new InvalidCritError(`Crit header missing expected values: ${missing.join(", ")}`);
    }

    return null;
  }

  /** @internal */
  private get expectedCrits(): unknown[] {
    return this._expectedCrits;
  }
}

JWTClaimsSeat.Crit = Crit;
