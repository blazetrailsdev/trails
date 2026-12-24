import type { Migration as ActiveRecordMigration } from "@blazetrails/activerecord/migration.js";
import { Definition, Schema } from "@blazetrails/activerecord/schema.js";
import { isModuleIncluded, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { StrongMigrations } from "./namespaces.js";
import type { Checker, Connection } from "./checker.js";

type Host = ActiveRecordMigration;

export async function migrate(this: Host, direction: "up" | "down"): Promise<void> {
  this.strongMigrationsChecker().direction = direction;
  await rbCallSuper(this, migrate, direction);
  if (this.strongMigrationsChecker().transactionDisabled) {
    await ((await this.connection) as Connection).beginDbTransaction();
  }
}

export async function methodMissing(
  this: Host,
  method: string,
  ...args: unknown[]
): Promise<unknown> {
  if (this instanceof Schema || isModuleIncluded(this.constructor, Definition)) {
    return await rbCallSuper(this, methodMissing, method, ...args);
  }

  const block = takeBlock(method, args);
  return await kernelCatch("safe", () =>
    this.strongMigrationsChecker().perform(method, ...args, () =>
      rbCallSuper(this, methodMissing, method, ...args, ...(block === undefined ? [] : [block])),
    ),
  );
}

export async function revert(this: Host, ...args: unknown[]): Promise<unknown> {
  if (this.strongMigrationsChecker().isVersionSafe()) {
    return await this.safetyAssured(async () => rbCallSuper(this, revert, ...args));
  } else {
    return await rbCallSuper(this, revert, ...args);
  }
}

export async function safetyAssured<T>(this: Host, block: () => Promise<T>): Promise<T> {
  return await (this.strongMigrationsChecker().constructor as typeof Checker).safetyAssured(block);
}

export function stopBang(
  this: Host,
  message: string,
  { header = "Custom check" }: { header?: string } = {},
): never {
  throw new StrongMigrations.UnsafeMigration(
    `\n=== ${header} #strong_migrations ===\n\n${message}\n`,
  );
}

/** @internal */
function strongMigrationsChecker(this: Host): Checker {
  return (this._strongMigrationsChecker ??= new StrongMigrations.Checker(this));
}

/** @noRailsEquivalent PERMANENT */
export function takeBlock(method: string, args: unknown[]): unknown {
  if (["changeColumnNull", "changeColumnDefault"].includes(method)) return undefined;
  return typeof args.at(-1) === "function" ? args.pop() : undefined;
}

export const Migration = {
  migrate,
  methodMissing,
  revert,
  safetyAssured,
  stopBang,
  strongMigrationsChecker,
};
