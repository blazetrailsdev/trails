import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { XML } from "../namespaces.js";

export class SyntaxError extends StandardError {
  static aggregate(errors: SyntaxError[]): SyntaxError | null {
    if (errors.length === 0) return null;
    if (errors.length === 1) return errors[0];

    const messages = ["Multiple errors encountered:"];
    for (const error of errors) {
      messages.push(error.toString());
    }
    return new this(messages.join("\n"));
  }

  domain: number | null = null;
  code: number | null = null;
  level: number | null;
  file: string | null;
  line: number | null;
  path: string | null = null;
  str1: string | null = null;
  str2: string | null = null;
  str3: string | null = null;
  int1: number | null = null;
  column: number | null;

  constructor(
    message?: string,
    level: number | null = null,
    line: number | null = null,
    column: number | null = null,
    file: string | null = null,
  ) {
    super(message);
    this.level = level;
    this.line = line;
    this.column = column;
    this.file = file;
  }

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
