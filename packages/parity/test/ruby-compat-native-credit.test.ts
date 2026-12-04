import { describe, expect, it } from "vitest";
import {
  NATIVE_CANDIDATES,
  NATIVE_REQUIRED,
} from "../../../eslint/ruby-compat-native-required.mjs";
import {
  JS_ENUMERABLE_ALIASES,
  NATIVE_FORM_ANALOGUES,
  TYPED_NATIVE_FORM,
} from "../lib/api-compare/enumerable-idioms.js";
import { NO_JS_CALL_FORM } from "../lib/api-compare/compare.js";
import { snakeToCamel } from "../lib/conventions.js";
import {
  RECEIVER_KEYED_RUBY_COMPAT_EXPORTS,
  RUBY_COMPAT_EXPORTS,
  rubyCallName,
} from "../lib/ruby-compat.js";

const native = { ...NATIVE_CANDIDATES, ...NATIVE_REQUIRED };

/**
 * Rows that demand a helper on a native receiver the call gates do not credit
 * natively yet. Only-shrink: each converges under the story it names.
 */
const UNCREDITED = new Map<string, string>([
  ["Hash#slice → slice", "ruby-compat-native-credits-and-sweep"],
  ["Kernel#Array → rbFArray", "ruby-compat-native-credits-and-sweep"],
  ["Symbol#to_s → symbolToS", "ruby-compat-native-identity-sweep"],
]);

const NATIVE_HOSTS: Record<string, object> = {
  array: Array.prototype,
  string: String.prototype,
  number: Number.prototype,
  object: Object,
};

function credited(ruby: string, kinds: readonly string[] = Object.keys(NATIVE_HOSTS)): boolean {
  if (JS_ENUMERABLE_ALIASES.has(ruby) || NATIVE_FORM_ANALOGUES.has(ruby)) return true;
  if (Object.hasOwn(TYPED_NATIVE_FORM, ruby)) return true;
  const name = snakeToCamel(ruby.replace(/[?!=]$/, ""));
  return kinds.some((kind) => {
    const host = NATIVE_HOSTS[kind];
    if (host === undefined) return false;
    if (kind === "object" && !Object.hasOwn(host, name)) return false;
    return typeof Reflect.get(host, name) === "function";
  });
}

function rows(): [mri: string, helper: string][] {
  return [
    ...RUBY_COMPAT_EXPORTS,
    ...[...RECEIVER_KEYED_RUBY_COMPAT_EXPORTS].map(
      ([mri, { tsExport }]) => [mri, tsExport] as [string, string],
    ),
  ];
}

describe("ruby-compat rows with a native form", () => {
  it("credit the native form for their Ruby call", () => {
    const missing = rows()
      .filter(
        ([mri, helper]) =>
          Object.hasOwn(native, helper) && !credited(rubyCallName(mri), native[helper].kinds),
      )
      .map(
        ([mri, helper]) => `${mri} → ${helper}: no native-form credit for \`${rubyCallName(mri)}\``,
      )
      .filter((row) => !UNCREDITED.has(row.split(":")[0]));
    expect(missing).toEqual([]);
  });

  it("holds no row whose Ruby call has no JS call form", () => {
    const dead = rows()
      .filter(([mri]) => NO_JS_CALL_FORM.has(rubyCallName(mri)))
      .map(([mri, helper]) => `${mri} → ${helper}`)
      .filter((row) => !UNCREDITED.has(row));
    expect(dead).toEqual([]);
  });

  it("lists no uncredited row that is now credited", () => {
    const stillOwed = new Set(
      rows()
        .filter(
          ([mri, helper]) =>
            NO_JS_CALL_FORM.has(rubyCallName(mri)) ||
            (Object.hasOwn(native, helper) && !credited(rubyCallName(mri), native[helper].kinds)),
        )
        .map(([mri, helper]) => `${mri} → ${helper}`),
    );
    expect([...UNCREDITED.keys()].filter((row) => !stillOwed.has(row))).toEqual([]);
  });
});
