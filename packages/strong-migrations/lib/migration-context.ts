import type { MigrationContext as ActiveRecordMigrationContext } from "@blazetrails/activerecord/migration.js";
import { BacktraceCleaner } from "@blazetrails/activesupport";
import { excBacktrace, excSetBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { StrongMigrations } from "./namespaces.js";

type Host = ActiveRecordMigrationContext & {
  strongMigrationsProcessException(e: Error): never;
};

export async function up(this: Host, ...args: unknown[]): Promise<unknown> {
  try {
    return await rbCallSuper(this, up, ...args);
  } catch (e) {
    if (!(e instanceof StandardError)) throw e;
    this.strongMigrationsProcessException(e);
  }
}

export async function down(this: Host, ...args: unknown[]): Promise<unknown> {
  try {
    return await rbCallSuper(this, down, ...args);
  } catch (e) {
    if (!(e instanceof StandardError)) throw e;
    this.strongMigrationsProcessException(e);
  }
}

export async function run(this: Host, ...args: unknown[]): Promise<unknown> {
  try {
    return await rbCallSuper(this, run, ...args);
  } catch (e) {
    if (!(e instanceof StandardError)) throw e;
    this.strongMigrationsProcessException(e);
  }
}

/** @internal */
function strongMigrationsProcessException(this: Host, e: Error): never {
  if (e.cause instanceof StrongMigrations.Error) {
    const backtrace = excBacktrace(e);
    const message = `${e.message.replace("\n\n\n", "\n\n")}\n`;
    Object.defineProperty(e, "cause", { value: null, configurable: true, writable: true });
    Object.defineProperty(e, "message", { value: message, configurable: true, writable: true });

    if (!TopLevel.Rake?.application?.options.trace) {
      const bc = new BacktraceCleaner();
      bc.addSilencer((line) => /strong-migrations/.test(line));
      excSetBacktrace(e, backtrace && bc.clean(backtrace));
    } else {
      excSetBacktrace(e, backtrace);
    }
  }

  throw e;
}

export const MigrationContext = { up, down, run, strongMigrationsProcessException };
