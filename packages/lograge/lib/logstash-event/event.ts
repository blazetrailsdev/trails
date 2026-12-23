import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { LogStash } from "./namespace.js";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { Time as DateTime } from "@blazetrails/date";
import { aryJoin } from "@blazetrails/ruby-compat/array";
import { hashAset, hashDelete, isInclude } from "@blazetrails/ruby-compat/hash";
import { constSet, rbObjClone } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { isPlainHash, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { hashMerge } from "./util.js";
import { FieldReference } from "./util/fieldreference.js";

type Data = Record<string, unknown>;

declare module "@blazetrails/date" {
  interface Time {
    toJSON(...args: unknown[]): string;
  }
}

export const Time = {
  toJSON(this: DateTime, ..._args: unknown[]): string {
    return this.xmlschema(3);
  },

  inspect(this: DateTime): string {
    return ActiveSupportJSON.encode(Time.toJSON.call(this));
  },
};

/** @noRailsEquivalent PERMANENT */
export function reopenTime(): void {
  rbModDefineMethod(DateTime, "toJSON", Time.toJSON);
  rbModDefineMethod(DateTime, "inspect", Time.inspect);
}

export class DeprecatedMethod extends StandardError {}

export class Event {
  private cancelled: boolean;
  private data: Data;

  constructor(data: Data = {}) {
    this.cancelled = false;

    this.data = data;
    if (Object.hasOwn(data, "@timestamp")) {
      const t = data["@timestamp"];
      if (typeof t === "string") {
        data["@timestamp"] = DateTime.parse(t).utc();
      }
    } else {
      data["@timestamp"] = DateTime.now().utc();
    }
    if (!isInclude(this.data, "@version")) data["@version"] = "1";
  }

  cancel(): void {
    this.cancelled = true;
  }

  uncancel(): void {
    this.cancelled = false;
  }

  isCancelled(): boolean {
    return this.cancelled;
  }

  clone(): Event {
    const copy: Data = {};
    for (const [k, v] of Object.entries(this.data)) {
      hashAset(copy, k, rbObjClone(v));
    }
    return new (this.constructor as typeof Event)(copy);
  }

  toString(): string {
    return this.sprintf(`${(this.get("@timestamp") as DateTime).xmlschema()} %{host} %{message}`);
  }

  get timestamp(): unknown {
    return this.data["@timestamp"];
  }

  set timestamp(val: unknown) {
    this.data["@timestamp"] = val;
  }

  unixTimestamp(): never {
    throw new DeprecatedMethod();
  }

  rubyTimestamp(): never {
    throw new DeprecatedMethod();
  }

  /** @noRailsEquivalent PERMANENT */
  get(str: string): unknown {
    if (str.startsWith("+")) {
      return null;
    } else {
      return FieldReference.exec(str, this.data);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  set<T>(str: string, value: T): T {
    const r = FieldReference.exec(str, this.data, (obj, key) => hashAset(obj, key, value));

    if (r == null) {
      if (!str.startsWith("[")) {
        return hashAset(this.data, str, value);
      }

      const parents = str.match(/(?<=\[)[^\]]+(?=\])/g) ?? [];
      const key = parents.pop()!;
      let obj = this.data;
      for (const p of parents) {
        if (Object.hasOwn(obj, p)) {
          obj = obj[p] as Data;
        } else {
          hashAset(obj, p, {});
          obj = obj[p] as Data;
        }
      }
      hashAset(obj, key, value);
    }
    return value;
  }

  fields(): never {
    throw new DeprecatedMethod();
  }

  toJSON(): string {
    return ActiveSupportJSON.encode(this.data);
  }

  toHash(): Data {
    return this.data;
  }

  overwrite(event: Event): void {
    this.data = event.toHash();
  }

  isInclude(key: string): boolean {
    return this.get(key) != null;
  }

  append(event: Event): Data {
    return hashMerge(this.data, event.toHash());
  }

  remove(str: string): unknown {
    return FieldReference.exec(str, this.data, (obj, key) => {
      return hashDelete(obj, key);
    });
  }

  sprintf(format: unknown): string {
    const string = rbObjAsString(format);
    if (!string.includes("%")) {
      return string;
    }

    return string.replace(/%\{[^}]+\}/g, (tok) => {
      const key = tok.slice(2, -1);

      if (key === "+%s") {
        return rbObjAsString((this.data["@timestamp"] as DateTime).toI());
      } else if (key.startsWith("+")) {
        throw new NameError(
          "undefined local variable or method 'org' for an instance of LogStash::Event",
          "org",
        );
      } else {
        const value = this.get(key);
        if (value == null) {
          return tok;
        } else if (Array.isArray(value)) {
          return aryJoin(value, ",");
        } else if (isPlainHash(value)) {
          return ActiveSupportJSON.encode(value);
        } else {
          return rbObjAsString(value);
        }
      }
    });
  }

  tag(value: unknown): void {
    if (this.get("tags") == null) this.set("tags", []);
    const tags = this.get("tags") as unknown[];
    if (!tags.some((item) => rbEqual(item, value))) tags.push(value);
  }
}
constSet(LogStash, "Event", Event);
constSet(Event, "DeprecatedMethod", DeprecatedMethod);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Event, null, "LogStash::Event"],
  [() => DeprecatedMethod, null, "LogStash::Event::DeprecatedMethod"],
]);
