import { extractOptionsBang, isPresent } from "@blazetrails/activesupport";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { Base } from "../base.js";
import { ReadOnlyError } from "../errors.js";
import { Locking } from "../namespaces.js";

export async function lockBang<T extends Base>(this: T, lock: boolean | string = true): Promise<T> {
  if (this.constructor.currentPreventingWrites()) {
    throw new ReadOnlyError("Lock query attempted while in readonly mode");
  }

  if (this.isPersisted()) {
    if (this.hasChangesToSave) {
      throw new RuntimeError(
        "Locking a record with unpersisted changes is not supported. Use " +
          "`save` to persist the changes, or `reload` to discard them " +
          `explicitly. Changed attributes: ${this.changed.map((attr) => rbInspect(attr)).join(", ")}.`,
      );
    }
    await (this as unknown as { reload(o: { lock: boolean | string }): Promise<unknown> }).reload({
      lock,
    });
  }

  return this;
}

export type TxOptions = { requiresNew?: boolean; joinable?: boolean; isolation?: string };

export async function withLock<T extends Base, R>(
  this: T,
  fn: () => Promise<R> | R,
): Promise<R | undefined>;
export async function withLock<T extends Base, R>(
  this: T,
  lockClause: boolean | string,
  fn: () => Promise<R> | R,
): Promise<R | undefined>;
export async function withLock<T extends Base, R>(
  this: T,
  options: TxOptions,
  fn: () => Promise<R> | R,
): Promise<R | undefined>;
export async function withLock<T extends Base, R>(
  this: T,
  lockClause: boolean | string,
  options: TxOptions,
  fn: () => Promise<R> | R,
): Promise<R | undefined>;
export async function withLock<T extends Base>(this: T, ...args: unknown[]): Promise<unknown> {
  const block = typeof args[args.length - 1] === "function" ? args.pop() : undefined;
  const transactionOpts = extractOptionsBang(args) as TxOptions;
  const lock = isPresent(args) ? (args[0] as boolean | string) : true;
  return await this.transaction(async () => {
    await lockBang.call(this, lock);
    return await (block as () => unknown)();
  }, transactionOpts);
}

export const Pessimistic = {
  lockBang,
  withLock,
};

Locking.Pessimistic = Pessimistic;
