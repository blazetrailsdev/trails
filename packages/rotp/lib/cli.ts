import { STDOUT } from "@blazetrails/ruby-compat/io";
import { Arguments, type Options } from "./arguments.js";
import "./constants.cli.generated.js";
import { ROTP } from "./rotp.js";

export class CLI {
  readonly filename: string;
  readonly argv: string | readonly string[];
  /** @internal */
  private _arguments: Arguments | null = null;

  constructor(filename: string, argv: string | readonly string[]) {
    this.filename = filename;
    this.argv = argv;
  }

  async run(): Promise<void> {
    STDOUT.puts(await this.output());
  }

  async errors(): Promise<string | null> {
    if (["time", "hmac"].includes((await this.options()).mode)) {
      if (((await this.options()).secret ?? "") === "") {
        return this.red("You must also specify a --secret. Try --help for help.");
      } else if (
        [...((await this.options()).secret ?? "")].some(
          (c) => ROTP.Base32.CHARS.indexOf(c.toUpperCase()) === -1,
        )
      ) {
        return this.red(
          "Secret must be in RFC4648 Base32 format - http://en.wikipedia.org/wiki/Base32#RFC_4648_Base32_alphabet",
        );
      }
    }
    return null;
  }

  async output(): Promise<string | null> {
    const options = await this.options();
    if (options.warnings != null) return options.warnings;
    if ((await this.errors()) != null) return this.errors();
    if (options.mode === "help") return this.arguments().toString();

    if (options.mode === "time") {
      return new ROTP.TOTP(options.secret!, options.toH()).now();
    } else if (options.mode === "hmac") {
      return new ROTP.HOTP(options.secret!, options.toH()).at(options.counter);
    }
    return null;
  }

  arguments(): Arguments {
    return (this._arguments ??= new Arguments(this.filename, this.argv));
  }

  async options(): Promise<Options> {
    return this.arguments().options();
  }

  red(string: string): string {
    return `\x1b[31m${string}\x1b[0m`;
  }
}
