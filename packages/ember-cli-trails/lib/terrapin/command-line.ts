import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";

export class CommandLine {
  private readonly _binary: string;
  private readonly _params: string;

  constructor(binary: string, params = "") {
    this._binary = binary;
    this._params = params;
  }

  command(interpolations: Record<string, unknown> = {}): string {
    return [this._binary, this.interpolate(this._params, interpolations)].join(" ").trim();
  }

  /** @internal */
  private interpolate(pattern: string, interpolations: Record<string, unknown>): string {
    return pattern.replace(/:\{?(\w+)\b\}?/g, (match, key: string) => {
      if (Object.hasOwn(interpolations, key)) {
        return this.shellQuoteAllValues(interpolations[key]);
      } else {
        return match;
      }
    });
  }

  /** @internal */
  private shellQuoteAllValues(values: unknown): string {
    return rbFArray(values)
      .map((value) => this.shellQuote(value))
      .join(" ");
  }

  /** @internal */
  private shellQuote(string: unknown): string {
    if (string == null) return "";
    const str = rbObjAsString(string);

    if (getProcessAdapter().platform() !== "win32") {
      if (str === "") {
        return "''";
      } else {
        return str
          .split("'")
          .map((m) => `'${m}'`)
          .join("\\'");
      }
    } else {
      return `"${str}"`;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CommandLine, null, "Terrapin::CommandLine"]]);
