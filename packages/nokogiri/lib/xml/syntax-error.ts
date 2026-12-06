import { SyntaxError as NokogiriSyntaxError } from "../syntax-error.js";
import { XML } from "../namespaces.js";

export class SyntaxError extends NokogiriSyntaxError {
  static aggregate(errors: SyntaxError[]): SyntaxError | null {
    if (errors.length === 0) return null;
    if (errors.length === 1) return errors[0];

    const messages = ["Multiple errors encountered:"];
    for (const error of errors) {
      messages.push(error.toString());
    }
    return new this(messages.join("\n"));
  }

  readonly domain: number | null = null;
  readonly code: number | null = null;
  readonly level: number | null = null;
  readonly file: string | null = null;
  readonly line: number | null = null;
  readonly path: string | null = null;
  readonly str1: string | null = null;
  readonly str2: string | null = null;
  readonly str3: string | null = null;
  readonly int1: number | null = null;
  readonly column: number | null = null;

  isNone(): boolean {
    return this.level === 0;
  }

  isWarning(): boolean {
    return this.level === 1;
  }

  isError(): boolean {
    return this.level === 2;
  }

  isFatal(): boolean {
    return this.level === 3;
  }

  override toString(): string {
    const message = super.toString().replace(/\r\n$|[\r\n]$/, "");
    return [this.locationToS(), this.levelToS(), message].filter((s) => s != null).join(": ");
  }

  /** @internal */
  private levelToS(): string | null {
    switch (this.level) {
      case 3:
        return "FATAL";
      case 2:
        return "ERROR";
      case 1:
        return "WARNING";
    }
    return null;
  }

  /** @internal */
  private isNilOrZero(attribute: number | null): boolean {
    return attribute == null || attribute === 0;
  }

  /** @internal */
  private locationToS(): string | null {
    if (this.isNilOrZero(this.line) && this.isNilOrZero(this.column)) return null;

    return `${this.line ?? ""}:${this.column ?? ""}`;
  }
}

XML.SyntaxError = SyntaxError;
