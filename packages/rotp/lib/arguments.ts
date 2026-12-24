import { rbFArray } from "@blazetrails/ruby-compat/array";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { OptionParser } from "@blazetrails/ruby-compat/optparse";
import { Struct } from "@blazetrails/ruby-compat/struct";
import "./constants.arguments.generated.js";

export class Options extends Struct.new("time", "counter", "mode", "digest", "secret", "warnings") {
  declare time: boolean | null;
  declare counter: number;
  declare mode: "time" | "hmac" | "help";
  declare digest: string | null;
  declare secret: string | null;
  declare warnings: string | null;
}

export class Arguments {
  static readonly Options: typeof Options = Options;

  /** @internal */
  private readonly filename: string;
  /** @internal */
  private readonly arguments: string[];
  /** @internal */
  private _options: Options | null = null;

  constructor(filename: string, arguments_: string | readonly string[]) {
    this.filename = filename;
    this.arguments = rbFArray(arguments_) as string[];
  }

  async options(): Promise<Options> {
    await this.parse();
    return this.optionsBang();
  }

  toString(): string {
    return this.parser().help() + "\n";
  }

  /** @internal */
  private optionsBang(): Options {
    return (this._options ??= this.defaultOptions());
  }

  /** @internal */
  private defaultOptions(): Options {
    const o = new Options();
    o.time = true;
    o.counter = 0;
    o.mode = "time";
    return o;
  }

  /** @internal */
  private toH(): Record<string, unknown> {
    return this.optionsBang().toH();
  }

  /** @internal */
  private async parse(): Promise<unknown> {
    if (this.arguments.length === 0) return (this.optionsBang().mode = "help");

    try {
      return await this.parser().parse(this.arguments);
    } catch (exception) {
      if (!(exception instanceof OptionParser.InvalidOption)) throw exception;
      this.optionsBang().mode = "help";
      return (this.optionsBang().warnings = this.red(exception.message + ". Try --help for help."));
    }
  }

  /** @internal */
  private parser(): OptionParser {
    const parser = new OptionParser();
    parser.banner = "";
    parser.separator(this.green("  Usage: ") + this.bold(`${this.filename} [options]`));
    parser.separator("");
    parser.separator(this.green("  Examples:   "));
    parser.separator(
      "    " +
        this.bold(`${this.filename} --secret p4ssword`) +
        "                       # Generates a time-based one-time password",
    );
    parser.separator(
      "    " +
        this.bold(`${this.filename} --hmac --secret p4ssword --counter 42`) +
        "   # Generates a counter-based one-time password",
    );
    parser.separator("");
    parser.separator(this.green("  Options:"));

    parser.on("-s", "--secret [SECRET]", "The shared secret", (secret) => {
      this.optionsBang().secret = secret as string | null;
    });

    parser.on("-c", "--counter [COUNTER]", "The counter for counter-based hmac OTP", (counter) => {
      this.optionsBang().counter = toI(counter) as number;
    });

    parser.on("-t", "--time", "Use time-based OTP according to RFC 6238 (default)", () => {
      this.optionsBang().mode = "time";
    });

    parser.on("-m", "--hmac", "Use counter-based OTP according to RFC 4226", () => {
      this.optionsBang().mode = "hmac";
    });

    parser.onTail("-h", "--help", "Show this message", () => {
      this.optionsBang().mode = "help";
    });

    parser.on(
      "-d",
      "--digest [ALGORITHM]",
      "Use algorithm for the digest (default sha1)",
      (digest) => {
        this.optionsBang().digest = digest as string | null;
      },
    );
    return parser;
  }

  /** @internal */
  private bold(string: string): string {
    return `\x1b[1m${string}\x1b[22m`;
  }

  /** @internal */
  private green(string: string): string {
    return `\x1b[32m${string}\x1b[0m`;
  }

  /** @internal */
  private red(string: string): string {
    return `\x1b[31m${string}\x1b[0m`;
  }
}
