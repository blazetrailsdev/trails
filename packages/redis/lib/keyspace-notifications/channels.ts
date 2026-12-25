import * as Channels from "./channels.js";
import { KeyspaceNotifications } from "../keyspace-notifications.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import type { Key } from "../commands.js";

export const FAMILIES = Object.freeze({
  keyspace: "__keyspace@",
  keyevent: "__keyevent@",
  subkeyspace: "__subkeyspace@",
  subkeyevent: "__subkeyevent@",
  subkeyspaceitem: "__subkeyspaceitem@",
  subkeyspaceevent: "__subkeyspaceevent@",
});

export type Family = keyof typeof FAMILIES;

/** @inventedArm rbGetKwargs — PERMANENT */
export function keyspace(
  key: Key,
  { db = 0, ...rest }: { db?: number | bigint | string } = {},
): string {
  rbGetKwargs(rest, []);
  return build("keyspace", db, key);
}

/** @inventedArm rbGetKwargs — PERMANENT */
export function keyevent(
  event: Key,
  { db = 0, ...rest }: { db?: number | bigint | string } = {},
): string {
  rbGetKwargs(rest, []);
  return build("keyevent", db, event);
}

/** @inventedArm rbGetKwargs — PERMANENT */
export function subkeyspace(
  key: Key,
  { db = 0, ...rest }: { db?: number | bigint | string } = {},
): string {
  rbGetKwargs(rest, []);
  return build("subkeyspace", db, key);
}

/** @inventedArm rbGetKwargs — PERMANENT */
export function subkeyevent(
  event: Key,
  { db = 0, ...rest }: { db?: number | bigint | string } = {},
): string {
  rbGetKwargs(rest, []);
  return build("subkeyevent", db, event);
}

/** @inventedArm rbGetKwargs — PERMANENT */
export function subkeyspaceitem(
  key: Key,
  subkey: Key,
  { db = 0, ...rest }: { db?: number | bigint | string } = {},
): string {
  rbGetKwargs(rest, []);
  if (typeof key === "string" ? key.includes("\n") : key.includes(0x0a))
    throw new ArgumentError('subkeyspaceitem keys must not contain "\\n"');

  const channel = build("subkeyspaceitem", db, key);
  return channel + "\n" + strNew(b(subkey));
}

/** @inventedArm rbGetKwargs — PERMANENT */
export function subkeyspaceevent(
  event: Key,
  key: Key,
  { db = 0, ...rest }: { db?: number | bigint | string } = {},
): string {
  rbGetKwargs(rest, []);
  const channel = build("subkeyspaceevent", db, event);
  return channel + "|" + strNew(b(key));
}

export function globEscape(value: Key): string {
  return strNew(b(value)).replace(/[*?[\]\\]/g, (char) => "\\" + char);
}

export function build(family: Family, db: number | bigint | string, suffix: Key): string {
  validateDbBang(db);
  const prefix = `${fetch<string>(FAMILIES, family)}${db}__:`;
  return strNew(b(prefix)) + strNew(b(suffix));
}

export function validateDbBang(db: unknown): void {
  if (
    db === "*" ||
    (Number.isInteger(db) && (db as number) >= 0) ||
    (typeof db === "bigint" && db >= 0n)
  )
    return;

  throw new ArgumentError(`db must be a non-negative Integer or "*", got ${rbInspect(db)}`);
}

KeyspaceNotifications.Channels = Channels;
