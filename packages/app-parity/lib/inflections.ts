import { jsRegexp } from "./js-regexp.js";
import type { Inflector } from "./schema.js";
import type { loadActiveSupport } from "./optional-peers.js";

type ActiveSupport = Awaited<ReturnType<typeof loadActiveSupport>>;
type Scope = Parameters<InstanceType<ActiveSupport["Inflections"]>["clear"]>[0];
type RubyRule = string | { $regexp: [source: string, options: string] };

export type InflectionCall =
  | [macro: "plural" | "singular", rule: RubyRule, replacement: string]
  | [macro: "irregular", singular: string, plural: string]
  | [macro: "uncountable", ...words: string[]]
  | [macro: "clear", scope: string];

function ruleOf(rule: RubyRule): RegExp | null {
  if (typeof rule === "string") return new RegExp(rule.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"));
  const [, source, flags] = /^\/([^]*)\/(\w*)$/.exec(jsRegexp(...rule.$regexp) ?? "") ?? [];
  return source === undefined ? null : new RegExp(source, flags);
}

function replacementOf(replacement: string, rule: RegExp): string {
  const found = new RegExp(`${rule.source}|`, rule.flags).exec("")!;
  const groups = found.groups ? 0 : found.length - 1;
  return replacement.replace(
    /\$|\\(?:k<(\w+)>|([\d\\&`']))/g,
    (match, name?: string, escaped = "") => {
      if (match === "$") return "$$";
      if (name !== undefined) return `$<${name}>`;
      if (escaped === "\\") return "\\";
      if (/[&`']/.test(escaped)) return `$${escaped}`;
      if (escaped === "0") return "$&";
      return Number(escaped) > groups ? "" : `$0${escaped}`;
    },
  );
}

export function appInflector(
  { Inflections, loadDefaults }: ActiveSupport,
  calls: readonly InflectionCall[],
): Inflector {
  const inflect = new Inflections();
  loadDefaults(inflect);
  for (const [macro, ...args] of calls) {
    if (macro === "uncountable") inflect.uncountable(...(args as string[]));
    else if (macro === "clear") inflect.clear(args[0] as Scope);
    else if (macro === "irregular") inflect.irregular(...(args as [string, string]));
    else {
      const [rule, replacement] = args as [RubyRule, string];
      if (typeof rule === "string") inflect.uncountables.delete(rule);
      const written = ruleOf(rule);
      if (written !== null) inflect[macro](written, replacementOf(replacement, written));
    }
  }
  const { plurals, singulars, uncountables } = inflect;
  const apply = (word: string, rules: typeof plurals): string => {
    if (word === "" || uncountables.isUncountable(word)) return word;
    const found = rules.find(({ rule }) => rule.test(word));
    return found ? word.replace(found.rule, found.replacement) : word;
  };
  return {
    pluralize: (word) => apply(word, plurals),
    singularize: (word) => apply(word, singulars),
  };
}
