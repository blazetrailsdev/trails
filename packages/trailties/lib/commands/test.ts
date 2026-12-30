import "../constants.test.generated.js";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { Base } from "../command/base.js";
import { UnrecognizedCommandError, root } from "../command.js";
import { RakeCommand } from "./rake.js";
import { TestUnitReporter } from "../test-unit/reporter.js";
import { Runner } from "../test-unit/runner.js";

export class TestCommand extends Base {
  static {
    this.noCommands(() => this.methodAdded("help"));

    this.desc("test [PATHS...]", "Run tests except system tests");
    this.methodAdded("perform");

    this.desc("models", "Run tests in test/models");
    this.methodAdded("models");
    this.desc("helpers", "Run tests in test/helpers");
    this.methodAdded("helpers");
    this.desc("channels", "Run tests in test/channels");
    this.methodAdded("channels");
    this.desc("controllers", "Run tests in test/controllers");
    this.methodAdded("controllers");
    this.desc("mailers", "Run tests in test/mailers");
    this.methodAdded("mailers");
    this.desc("integration", "Run tests in test/integration");
    this.methodAdded("integration");
    this.desc("jobs", "Run tests in test/jobs");
    this.methodAdded("jobs");
    this.desc("mailboxes", "Run tests in test/mailboxes");
    this.methodAdded("mailboxes");

    this.desc("all", "Run all tests, including system tests");
    this.methodAdded("all");
    this.desc("functionals", "Run tests in test/controllers, test/mailers, and test/functional");
    this.methodAdded("functionals");
    this.desc("units", "Run tests in test/models, test/helpers, and test/unit");
    this.methodAdded("units");
    this.desc("system", "Run system tests only");
    this.methodAdded("system");
    this.desc("generators", "Run tests in test/lib/generators");
    this.methodAdded("generators");
  }

  static executable(...args: [string?]): string {
    return args.length === 0 ? TestUnitReporter.executable : super.executable(...args);
  }

  async help(commandName: string | null = null, ..._rest: unknown[]): Promise<void> {
    await super.help(commandName);
    if (commandName === "test") {
      this.say("");
      this.say(await (this.constructor as typeof TestCommand).classUsage());
    }
    this.say("");
    if ((await rbFSystem("vitest", "--help")) == null) {
      throw new LoadError("cannot load such file -- vitest");
    }
  }

  async perform(...args: string[]): Promise<void> {
    LOAD_PATH.push(root()!.join("test").toString());

    Runner.parseOptions(args);
    if (!(this.args as string[]).some((arg) => TestCommand.EXACT_TEST_ARGUMENT_PATTERN.test(arg))) {
      await this.runPrepareTask();
    }
    await Runner.run(args);
  }

  async models(...args: string[]): Promise<void> {
    await this.perform("test/models", ...args);
  }

  async helpers(...args: string[]): Promise<void> {
    await this.perform("test/helpers", ...args);
  }

  async channels(...args: string[]): Promise<void> {
    await this.perform("test/channels", ...args);
  }

  async controllers(...args: string[]): Promise<void> {
    await this.perform("test/controllers", ...args);
  }

  async mailers(...args: string[]): Promise<void> {
    await this.perform("test/mailers", ...args);
  }

  async integration(...args: string[]): Promise<void> {
    await this.perform("test/integration", ...args);
  }

  async jobs(...args: string[]): Promise<void> {
    await this.perform("test/jobs", ...args);
  }

  async mailboxes(...args: string[]): Promise<void> {
    await this.perform("test/mailboxes", ...args);
  }

  async all(...args: string[]): Promise<void> {
    await this.perform("test/**/*.test.ts", ...args);
  }

  async functionals(...args: string[]): Promise<void> {
    await this.perform("test/controllers", "test/mailers", "test/functional", ...args);
  }

  async units(...args: string[]): Promise<void> {
    await this.perform("test/models", "test/helpers", "test/unit", ...args);
  }

  async system(...args: string[]): Promise<void> {
    await this.perform("test/system", ...args);
  }

  async generators(...args: string[]): Promise<void> {
    await this.perform("test/lib/generators", ...args);
  }

  /** @internal */
  private static readonly EXACT_TEST_ARGUMENT_PATTERN = new RegExp(
    `^-n|^--name\\b|${Runner.PATH_ARGUMENT_PATTERN.source}`,
    "m",
  );

  /** @internal */
  private async runPrepareTask(): Promise<void> {
    try {
      await RakeCommand.perform("test:prepare", [], {});
    } catch (error) {
      if (!(error instanceof UnrecognizedCommandError && error.name === "test:prepare")) {
        throw error;
      }
    }
  }
}
