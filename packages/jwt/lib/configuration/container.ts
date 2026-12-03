import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { DecodeConfiguration } from "./decode-configuration.js";

const DEPRECATION_WARNINGS_VALUES = Object.freeze(["once", "warn", "silent"]);

export class Container {
  decode!: DecodeConfiguration;
  strictBase64Decoding?: unknown;
  private _deprecationWarnings!: string;

  constructor() {
    this.resetBang();
  }

  resetBang(): void {
    this.decode = new DecodeConfiguration();

    this.deprecationWarnings = "once";
  }

  get deprecationWarnings(): string {
    return this._deprecationWarnings;
  }

  set deprecationWarnings(value: string) {
    if (!DEPRECATION_WARNINGS_VALUES.includes(value)) {
      throw new ArgumentError(
        `Invalid deprecation_warnings value ${value}. Supported values: [${DEPRECATION_WARNINGS_VALUES.map((v) => `:${v}`).join(", ")}]`,
      );
    }

    this._deprecationWarnings = value;
  }
}
