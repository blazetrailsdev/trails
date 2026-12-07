import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import { VERSION } from "./version.js";

let adaptersStore: unknown[] | null = null;

export function adapters(): unknown[] {
  return (adaptersStore ??= []);
}

export const OrmAdapter = { name: "OrmAdapter", VERSION, adapters } as {
  name: string;
  VERSION: string;
  adapters: typeof adapters;
} & Record<string, unknown>;

constSet(TopLevel, "OrmAdapter", OrmAdapter);
