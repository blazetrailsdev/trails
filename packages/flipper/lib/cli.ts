import "./constants.cli.generated.js";
import { Base } from "@blazetrails/thor/shell";
import type { Basic } from "@blazetrails/thor/shell/basic";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { extend } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbFRequireFile } from "@blazetrails/ruby-compat/load";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { rbInspect, rbModName } from "@blazetrails/ruby-compat/object";
import { OptionParser } from "@blazetrails/ruby-compat/optparse";
import {
  ARGV,
  env as ENV,
  exit,
  setEnv,
  stderr as $stderr,
  stdout as $stdout,
  type StdStream,
} from "@blazetrails/ruby-compat/process-adapter";
import { ZeroDivisionError } from "@blazetrails/ruby-compat/rational";
import { capitalize } from "@blazetrails/ruby-compat/string/case-mapping";
import type { Feature } from "./feature.js";
import { Flipper } from "./flipper.js";
import { VERSION } from "./version.js";

type Streams = { stdout?: StdStream; stderr?: StdStream };
type RedirectableShell = Basic & typeof ShellOutput;
type CommandAction = (...args: string[]) => unknown;

const ShellOutput = {
  _stdout: $stdout,
  _stderr: $stderr,

  stdout(): StdStream {
    return this._stdout;
  },

  stderr(): StdStream {
    return this._stderr;
  },

  redirect({ stdout = $stdout, stderr = $stderr }: Streams = {}): void {
    [this._stdout, this._stderr] = [stdout, stderr];
  },
};

class UI {
  shell!: RedirectableShell;

  info(msg: string): void {
    this.shell.say(msg);
  }

  error(msg: string): void {
    this.shell.sayError(msg, $stderr.isTTY ? ":red" : null);
  }

  trace(e: Error): void {
    if (ENV["DEBUG"] == null) return;
    this.shell.sayError(`${rbModName(e.constructor)}: ${e.message}\n${e.stack ?? ""}`);
  }

  addColor(string: string, ...color: string[]): string {
    return this.shell.setColor(string, ...color);
  }
}

class Command extends OptionParser {
  description: string | null = null;
  loadEnvironment: boolean;
  /** @internal */
  private _action: CommandAction;

  constructor({ programName = null }: { programName?: string | null } = {}) {
    super();
    if (programName != null) this.programName = programName;
    this.loadEnvironment = true;
    this._action = () => {};
  }

  async run(argv: string[]): Promise<unknown> {
    let args: string[];
    try {
      args = await this.permute(argv);
    } catch (e) {
      if (!(e instanceof ZeroDivisionError)) throw e;
      throw new OptionParser.InvalidArgument("percentage denominator must not be zero");
    }
    return await this._action(...args);
  }

  action(block: CommandAction): void {
    this._action = block;
  }

  isHelpRequested(argv: string[]): boolean {
    const terminator = argv.indexOf("--");
    argv = terminator === -1 ? [...argv] : argv.slice(0, terminator);

    while (argv.length !== 0) {
      const arg = argv.shift()!;
      if (arg === "-h" || arg === "--help") return true;

      let m: RegExpMatchArray | null;
      let switch_: unknown = null;
      if ((m = arg.match(/^--([^=]+)$(?![\s\S])/))) switch_ = this.search("long", m[1]);
      else if ((m = arg.match(/^-(\w)$(?![\s\S])/))) switch_ = this.search("short", m[1]);
      if (switch_ instanceof OptionParser.Switch.RequiredArgument) argv.shift();
    }

    return false;
  }
}

export class CLI extends OptionParser {
  static async run(argv: string[] = ARGV): Promise<void> {
    return await new this().run(argv);
  }

  static readonly DEFAULT_REQUIRE = "./config/environment";

  static readonly ShellOutput = ShellOutput;
  static readonly Command = Command;

  shell: RedirectableShell;
  /** @internal */
  private _require: string;
  /** @internal */
  private _commands: Map<string, Command>;
  /** @internal */
  private _ui: UI | null = null;

  constructor({
    stdout = $stdout,
    stderr = $stderr,
    shell = new Base.shell(),
  }: Streams & { shell?: Basic } = {}) {
    super();

    this.programName = "flipper";
    this.version = VERSION;
    this._require = ENV["FLIPPER_REQUIRE"] ?? CLI.DEFAULT_REQUIRE;
    this._commands = new Map();

    extend(shell, ShellOutput);
    this.shell = shell as RedirectableShell;
    this.shell.redirect({ stdout, stderr });

    for (const action of ["enable", "disable"] as const) {
      this.command(action, (c) => {
        c.banner = `Usage: ${c.programName} [options] <feature>`;
        c.description = `${capitalize(action, [])} a feature`;

        const values: unknown[] = [];

        c.on("-a id", "--actor=id", `${action} for an actor`, (id) => {
          values.push(new Flipper.Actor(id));
        });
        c.on("-g name", "--group=name", `${action} for a group`, (name) => {
          values.push(new Flipper.Types.Group(name as string));
        });
        c.on(
          "-p NUM",
          "--percentage-of-actors=NUM",
          rbCNumeric,
          `${action} for a percentage of actors`,
          (num) => {
            values.push(this.percentage(Flipper.Types.PercentageOfActors, num));
          },
        );
        c.on(
          "-t NUM",
          "--percentage-of-time=NUM",
          rbCNumeric,
          `${action} for a percentage of time`,
          (num) => {
            values.push(this.percentage(Flipper.Types.PercentageOfTime, num));
          },
        );
        c.on(
          "-x expressions",
          "--expression=JSON",
          `${action} for the given expression`,
          (json) => {
            try {
              const expression = Flipper.Expression.build(JSON.parse(json as string));

              if (!(expression instanceof Flipper.Expression)) {
                throw new ArgumentError(`${rbInspect(expression.value)} is not an expression`);
              }
              if (action === "enable" && expression.isEmptyGroups()) {
                throw new ArgumentError(
                  `${rbInspect(expression.value)} contains empty Any/All groups`,
                );
              }

              values.push(expression);
            } catch (e) {
              if (e instanceof JSON.ParserError) {
                this.ui.error(`JSON parse error ${e.message}`);
                this.ui.trace(e);
                exit(1);
              } else if (e instanceof ArgumentError || e instanceof NameError) {
                this.ui.error(`Invalid expression: ${e.message}`);
                this.ui.trace(e);
                exit(1);
              }
              throw e;
            }
          },
        );

        c.action(async (feature) => {
          if (feature == null) this.usageErrorBang(c.help(), "Missing feature name");
          const f = Flipper.feature(feature);

          if (values.length === 0) {
            await f[action]();
          } else {
            for (const value of values) await f[action](value);
          }

          this.ui.info(await this.featureDetails(f));
        });
      });
    }

    this.command("list", (c) => {
      c.description = "List defined features";
      c.action(async () => {
        this.ui.info(await this.featureSummary(await Flipper.features()));
      });
    });

    this.command("show", (c) => {
      c.banner = `Usage: ${c.programName} [options] <feature>`;
      c.description = "Show a defined feature";
      c.action(async (feature) => {
        if (feature == null) this.usageErrorBang(c.help(), "Missing feature name");
        this.ui.info(await this.featureDetails(Flipper.feature(feature)));
      });
    });

    this.command("export", (c) => {
      c.description = "Export features as JSON";
      c.action(async () => {
        const export_ = await Flipper.export({ format: "json", version: 1 });
        this.ui.info(export_.contents as string);
      });
    });

    this.command("help", (c) => {
      c.loadEnvironment = false;
      c.action((command) => {
        if (command != null && !this._commands.has(command)) {
          this.usageErrorBang(this.help(), `Unknown command: ${command}`);
        }
        this.ui.info(command != null ? this._commands.get(command)!.help() : this.help());
      });
    });

    this.onTail(
      "-r path",
      `The path to load your application. Default: ${this._require}`,
      (path) => {
        this._require = path as string;
      },
    );

    this.onTail("-h", "--help", "Print help message", () => {
      this.ui.info(this.help());
      exit();
    });

    this.onTail("-v", "--version", "Print version", () => {
      this.ui.info(this.ver()!);
      exit();
    });

    this.banner = `Usage: ${this.programName} [options] <command>`;
    this.separator("");
    this.separator("Commands:");

    const pad = Math.max(...[...this._commands.keys()].map((name) => name.length)) + 2;
    for (const [name, command] of this._commands) {
      if (command.description != null) {
        this.separator(`  ${name.padEnd(pad, " ")} ${command.description}`);
      }
    }

    this.separator("");
    this.separator("Options:");
  }

  async run(argv: string[]): Promise<void> {
    try {
      const [command, ...args] = await this.order(argv);

      const cmd = this._commands.get(command);
      if (cmd) {
        if (cmd.isHelpRequested(args)) {
          this.ui.info(cmd.help());
          exit();
        }

        if (cmd.loadEnvironment) await this.loadEnvironmentBang();
        await cmd.run(args);
      } else if (command != null) {
        this.usageErrorBang(this.help(), `Unknown command: ${command}`);
      } else {
        this.ui.info(this.help());
      }
    } catch (e) {
      if (!(e instanceof OptionParser.ParseError)) throw e;
      this.ui.error(e.message);
      exit(1);
    }
  }

  command(name: string, block: (command: Command) => void): void {
    this._commands.set(name, new Command({ programName: `${this.programName} ${name}` }));
    block(this._commands.get(name)!);
  }

  percentage<T>(type: new (value: unknown) => T, value: unknown): T {
    try {
      return new type(value);
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      throw new OptionParser.InvalidArgument(e.message);
    }
  }

  usageErrorBang(usage: string, message: string): never {
    this.ui.info(usage);
    this.ui.error(message);
    exit(1);
  }

  async loadEnvironmentBang(): Promise<void> {
    try {
      if (ENV["FLIPPER_CLOUD_LOGGING_ENABLED"] == null) {
        setEnv("FLIPPER_CLOUD_LOGGING_ENABLED", "false");
      }
      await rbFRequireFile(File.expandPath(this._require));
    } catch (e) {
      if (!(e instanceof LoadError)) throw e;
      this.ui.error(e.message);
      exit(1);
    }
  }

  async featureSummary(features: Iterable<Feature>): Promise<string> {
    features = [...features];
    const padding = Math.max(...(features as Feature[]).map((f) => f.key.length));

    return (
      await Promise.all(
        (features as Feature[]).map(async (feature) => {
          let summary: string;
          switch (await feature.state()) {
            case "on":
              summary = this.colorize("⏺ enabled", [":GREEN"]);
              break;
            case "off":
              summary = "⦸ disabled";
              break;
            default:
              summary =
                `${this.colorize("◯ enabled", [":YELLOW"])} for ` +
                (
                  await Promise.all(
                    (await feature.enabledGates()).map(async (gate) => {
                      switch (gate.name) {
                        case "actor":
                          return this.pluralize(
                            (await feature.actorsValue()).size,
                            "actor",
                            "actors",
                          );
                        case "group":
                          return this.pluralize(
                            (await feature.groupsValue()).size,
                            "group",
                            "groups",
                          );
                        case "percentage_of_actors":
                          return `${await feature.percentageOfActorsValue()}% of actors`;
                        case "percentage_of_time":
                          return `${await feature.percentageOfTimeValue()}% of time`;
                        case "expression":
                          return "an expression";
                      }
                      return null;
                    }),
                  )
                ).join(", ");
          }

          return this.colorize(feature.key.padEnd(padding), [":BOLD", ":WHITE"]) + ` is ${summary}`;
        }),
      )
    ).join("\n");
  }

  async featureDetails(feature: Feature): Promise<string> {
    let summary: string;
    switch (await feature.state()) {
      case "on":
        summary = this.colorize("⏺ enabled", [":GREEN"]);
        break;
      case "off":
        summary = "⦸ disabled";
        break;
      default: {
        const lines = await Promise.all(
          (await feature.enabledGates()).map(async (gate) => {
            switch (gate.name) {
              case "actor":
                return [
                  this.pluralize((await feature.actorsValue()).size, "actor", "actors"),
                ].concat([...(await feature.actorsValue())].map((actor) => `- ${actor}`));
              case "group":
                return [
                  this.pluralize((await feature.groupsValue()).size, "group", "groups"),
                ].concat([...(await feature.groupsValue())].map((group) => `  - ${group}`));
              case "percentage_of_actors":
                return `${await feature.percentageOfActorsValue()}% of actors`;
              case "percentage_of_time":
                return `${await feature.percentageOfTimeValue()}% of time`;
              case "expression": {
                const json = this.indent(JSON.prettyGenerate(await feature.expressionValue()), 2);
                return `the expression: \n${this.colorize(json, [":MAGENTA"])}`;
              }
            }
            return null;
          }),
        );

        summary =
          `${this.colorize("◯ conditionally enabled", [":YELLOW"])} for:\n` +
          this.indent(lines.flat().join("\n"), 2);
      }
    }

    return `${this.colorize(feature.key, [":BOLD", ":WHITE"])} is ${summary}`;
  }

  pluralize(count: number, singular: string, plural: string): string {
    return `${count} ${count === 1 ? singular : plural}`;
  }

  colorize(text: string, colors: string[]): string {
    return this.ui.addColor(text, ...colors);
  }

  get ui(): UI {
    if (!this._ui) {
      const ui = new UI();
      ui.shell = this.shell;
      this._ui = ui;
    }
    return this._ui;
  }

  indent(text: string, spaces: number): string {
    return text.replace(/^/gm, " ".repeat(spaces));
  }
}
