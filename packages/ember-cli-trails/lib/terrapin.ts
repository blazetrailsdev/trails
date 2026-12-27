import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";

/** @noRailsEquivalent PERMANENT */
export class CommandLine {
  private readonly _binary: string;
  private readonly _params: string;

  /** @noRailsEquivalent PERMANENT */
  constructor(binary: string, params = "") {
    this._binary = binary;
    this._params = params;
  }

  /** @noRailsEquivalent PERMANENT */
  command(interpolations: Record<string, unknown> = {}): string {
    return [this._binary, this.interpolate(this._params, interpolations)].join(" ").trim();
  }

  /** @noRailsEquivalent PERMANENT */
  interpolate(pattern: string, interpolations: Record<string, unknown>): string {
    return pattern.replace(/:\{?(\w+)\b\}?/g, (match, key: string) => {
      if (Object.hasOwn(interpolations, key)) {
        return this.shellQuoteAllValues(interpolations[key]);
      } else {
        return match;
      }
    });
  }

  /** @noRailsEquivalent PERMANENT */
  shellQuoteAllValues(values: unknown): string {
    return rbFArray(values)
      .map((value) => this.shellQuote(value))
      .join(" ");
  }

  /** @noRailsEquivalent PERMANENT */
  shellQuote(value: unknown): string {
    if (value == null) return "";
    const string = rbObjAsString(value);

    if (getProcessAdapter().platform() !== "win32") {
      if (string === "") {
        return "''";
      } else {
        return string
          .split("'")
          .map((m) => `'${m}'`)
          .join("\\'");
      }
    } else {
      return `"${string}"`;
    }
  }
}
