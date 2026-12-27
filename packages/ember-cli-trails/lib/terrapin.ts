import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";

/** @noRailsEquivalent PERMANENT */
export class CommandLine {
  private readonly binary: string;
  private readonly params: string;

  /** @noRailsEquivalent PERMANENT */
  constructor(binary: string, params = "") {
    this.binary = binary;
    this.params = params;
  }

  /** @noRailsEquivalent PERMANENT */
  command(interpolations: Record<string, unknown> = {}): string {
    return [this.binary, this.interpolate(this.params, interpolations)].join(" ").trim();
  }

  private interpolate(pattern: string, interpolations: Record<string, unknown>): string {
    return pattern.replace(/:\{?(\w+)\b\}?/g, (match, key: string) => {
      if (Object.hasOwn(interpolations, key)) {
        return this.shellQuoteAllValues(interpolations[key]);
      } else {
        return match;
      }
    });
  }

  private shellQuoteAllValues(values: unknown): string {
    return rbFArray(values)
      .map((value) => this.shellQuote(value))
      .join(" ");
  }

  private shellQuote(value: unknown): string {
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
