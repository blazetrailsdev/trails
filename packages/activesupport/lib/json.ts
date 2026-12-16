import { Date as RubyDate } from "@blazetrails/date";
import { Hash, transformValuesBang } from "@blazetrails/ruby-compat/hash";
import { JSON as RbJSON } from "@blazetrails/ruby-compat/json";
import { ArgumentError } from "./hash-utils.js";
import * as JsonEncoding from "./json/encoding.js";
import { zone } from "./time-zone-config.js";
import type { TimeZone } from "./values/time-zone.js";
import { ActiveSupport } from "./namespaces.js";
import * as JSON from "./json.js";

export { Encoding } from "./json/encoding.js";

export let parseJsonTimes: boolean | undefined = undefined;

export function setParseJsonTimes(value: boolean | undefined): void {
  parseJsonTimes = value;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_REGEX =
  /^(?:\d{4}-\d{2}-\d{2}|\d{4}-\d{1,2}-\d{1,2}[T \t]+\d{1,2}:\d{2}:\d{2}(\.[0-9]*)?(([ \t]*)Z|[-+]\d{2}?(:\d{2})?)?)$/;

/** @internal */
function convertDatesFrom(data: unknown): unknown {
  if (data == null) {
    return null;
  } else if (typeof data === "string" && DATE_REGEX.test(data)) {
    try {
      return RubyDate.parse(data);
    } catch (error) {
      if (!(error instanceof ArgumentError)) throw error;
      return data;
    }
  } else if (typeof data === "string" && DATETIME_REGEX.test(data)) {
    try {
      return (zone() as TimeZone).parse(data);
    } catch (error) {
      if (!(error instanceof ArgumentError)) throw error;
      return data;
    }
  } else if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) data[i] = convertDatesFrom(data[i]);
    return data;
  } else if (data instanceof Hash) {
    return transformValuesBang(data, (value) => convertDatesFrom(value));
  } else if (
    data !== null &&
    typeof data === "object" &&
    Object.getPrototypeOf(data) === Object.prototype
  ) {
    const hash = data as Record<string, unknown>;
    for (const key of Object.keys(hash)) hash[key] = convertDatesFrom(hash[key]);
    return hash;
  } else {
    return data;
  }
}

export namespace ActiveSupportJSON {
  export import encode = JsonEncoding.encode;

  export import dump = JsonEncoding.dump;

  export function decode(
    json: string | Uint8Array,
    options: Parameters<typeof RbJSON.parse>[1] | null = null,
  ): unknown {
    const data = options ? RbJSON.parse(json, { ...options }) : RbJSON.parse(json);

    if (parseJsonTimes != null && parseJsonTimes !== false) {
      return convertDatesFrom(data);
    } else {
      return data;
    }
  }

  export const load = decode;

  export function parseError(): typeof RbJSON.ParserError {
    return RbJSON.ParserError;
  }
}

ActiveSupport.JSON = JSON;
