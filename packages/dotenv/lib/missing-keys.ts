import { rbInspect } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class Error extends StandardError {}

export class MissingKeys extends Error {
  constructor(keys: readonly string[]) {
    const keyWord = `key${keys.length > 1 ? "s" : ""}`;
    super(`Missing required configuration ${keyWord}: ${rbInspect(keys)}`);
  }
}
