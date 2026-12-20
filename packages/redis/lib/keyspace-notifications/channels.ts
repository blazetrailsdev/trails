import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";

export const FAMILIES = Object.freeze({
  keyspace: "__keyspace@",
  keyevent: "__keyevent@",
  subkeyspace: "__subkeyspace@",
  subkeyevent: "__subkeyevent@",
  subkeyspaceitem: "__subkeyspaceitem@",
  subkeyspaceevent: "__subkeyspaceevent@",
});

export type Family = keyof typeof FAMILIES;

export function keyspace(key: string, { db = 0 }: { db?: number | string } = {}): string {
  return build("keyspace", db, key);
}

export function keyevent(event: string, { db = 0 }: { db?: number | string } = {}): string {
  return build("keyevent", db, event);
}

export function subkeyspace(key: string, { db = 0 }: { db?: number | string } = {}): string {
  return build("subkeyspace", db, key);
}

export function subkeyevent(event: string, { db = 0 }: { db?: number | string } = {}): string {
  return build("subkeyevent", db, event);
}

export function subkeyspaceitem(
  key: string,
  subkey: string,
  { db = 0 }: { db?: number | string } = {},
): string {
  if (key.includes("\n")) throw new ArgumentError('subkeyspaceitem keys must not contain "\\n"');

  const channel = build("subkeyspaceitem", db, key);
  return channel + "\n" + subkey;
}

export function subkeyspaceevent(
  event: string,
  key: string,
  { db = 0 }: { db?: number | string } = {},
): string {
  const channel = build("subkeyspaceevent", db, event);
  return channel + "|" + key;
}

export function globEscape(value: string): string {
  return value.replace(/[*?[\]\\]/g, (char) => "\\" + char);
}

/** @internal */
export function build(family: Family, db: number | string, suffix: string): string {
  validateDbBang(db);
  const prefix = `${FAMILIES[family]}${db}__:`;
  return prefix + suffix;
}

/** @internal */
export function validateDbBang(db: unknown): void {
  if (db === "*" || (Number.isInteger(db) && (db as number) >= 0)) return;

  throw new ArgumentError(`db must be a non-negative Integer or "*", got ${rbInspect(db)}`);
}
