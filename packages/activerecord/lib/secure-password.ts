import { camelize } from "@blazetrails/activesupport";
import { ArgumentError, hasSecurePassword } from "@blazetrails/activemodel";
import { toH } from "@blazetrails/ruby-compat/array";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { hashAref, keys } from "@blazetrails/ruby-compat/hash";
import type { Base } from "./base.js";
import { ActiveRecord } from "./namespaces.js";
import * as SecurePassword from "./secure-password.js";

export { hasSecurePassword };

export async function authenticateBy<T extends typeof Base>(
  this: T,
  attributes: Record<string, unknown> | { toH(): Record<string, unknown> | Map<string, unknown> },
): Promise<InstanceType<T> | null> {
  const hash = toH(attributes);
  const [passwords, identifiers] = partition(
    keys(hash),
    (name) => !this.hasAttribute(name) && this.hasAttribute(`${name}_digest`),
  ).map((names) => Object.fromEntries(names.map((name) => [name, hashAref(hash, name)])));

  if (Object.keys(passwords).length === 0) {
    throw new ArgumentError("One or more password arguments are required");
  }
  if (Object.keys(identifiers).length === 0) {
    throw new ArgumentError("One or more finder arguments are required");
  }

  if (Object.values(passwords).some((value) => value == null || value === "")) return null;

  const record = (await (this as unknown as { findBy(h: object): Promise<Base | null> }).findBy(
    identifiers,
  )) as (InstanceType<T> & Record<string, (value: unknown) => unknown>) | null;
  if (record) {
    const count = Object.entries(passwords).filter(([name, value]) =>
      record[`authenticate${camelize(name)}`].call(record, value),
    ).length;
    return count === Object.keys(passwords).length ? record : null;
  } else {
    new (this as unknown as new (attributes: object) => Base)(passwords);
    return null;
  }
}

ActiveRecord.SecurePassword = SecurePassword;
