import type { Deprecation } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Config } from "./config.js";
import type { PaginatableArray, PaginateArrayOptions } from "./models/array-extension.js";

export interface KaminariNamespace {
  name: string;
  VERSION: string;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _config?: Config;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _deprecator?: Deprecation;
  configure<T>(block: (config: Config) => T): T;
  config(): Config;
  deprecator(): Deprecation;
  paginateArray<T>(array: T[], options?: PaginateArrayOptions): PaginatableArray<T>;
}

export const Kaminari = { name: "Kaminari" } as KaminariNamespace;

constSet(TopLevel, "Kaminari", Kaminari);
constSet(Kaminari, "Helpers", { name: "Kaminari::Helpers" });
