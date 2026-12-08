import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import type { Base, NotSupportedError } from "./base.js";
import type { ToAdapter } from "./to-adapter.js";
import type { ActiveRecord } from "./adapters/active-record.js";

let adaptersStore: (typeof Base)[] | null = null;

export function adapters(): (typeof Base)[] {
  return (adaptersStore ??= []);
}

export const OrmAdapter: {
  name: string;
  VERSION?: string;
  adapters: typeof adapters;
  Base?: typeof Base;
  NotSupportedError?: typeof NotSupportedError;
  ToAdapter?: typeof ToAdapter;
  ActiveRecord?: typeof ActiveRecord;
} = { name: "OrmAdapter", adapters };

constSet(TopLevel, "OrmAdapter", OrmAdapter);
