import type { ItemResult, RubyFile } from "./app-compare.js";
import type { NameJoin } from "./levels.js";
import { normalize } from "./test-compare/normalize.js";

interface Title {
  name: string;
  interpolated?: boolean;
}

export interface RubyTest extends Title {
  line: number;
  path?: string[];
  groups?: Title[];
  isNested?: boolean;
}

export interface Example extends RubyTest {
  includes?: string | null;
  context?: boolean;
}

export interface SharedExamples {
  name: string;
  groups: Title[];
  tests: Example[];
}

export interface TsTest {
  groups: string;
  title: string;
  isPending: boolean;
}

const MINITEST = /(^|\/)(test_[^/]*|[^/]*_(test|spec))\.rb$/;

const INTERPOLATION = /#\{[^}]*\}/;

export function interpolationPattern(name: string): RegExp {
  const parts = normalize(name).split(INTERPOLATION);
  return new RegExp(`^${parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}$`);
}

function expandShared(
  tests: readonly Example[],
  own: readonly SharedExamples[],
  common: readonly SharedExamples[],
  within: readonly SharedExamples[] = [],
): Example[] {
  return tests.flatMap((test) => {
    if (test.includes === undefined) return [test];
    const { groups = [], line } = test;
    const isVisible = (shared: SharedExamples): boolean =>
      shared.name === test.includes && shared.groups.every((g, i) => g.name === groups[i]?.name);
    const [nearest] = own.filter(isVisible).sort((a, b) => b.groups.length - a.groups.length);
    const shared = nearest ?? common.find(isVisible);
    if (shared === undefined || within.includes(shared)) return test.context ? [] : [test];
    const included = shared.tests.map((t) => ({
      ...t,
      line,
      groups: [...groups, ...(t.groups ?? [])],
    }));
    return expandShared(included, own, common, [...within, shared]);
  });
}

export function joinSpecs(
  files: Record<string, RubyFile>,
  nameJoin: NameJoin = "nested",
): Record<string, RubyFile> {
  const common = Object.values(files).flatMap(({ shared = [] }) =>
    shared.filter((s) => s.groups.length === 0),
  );
  const joined = Object.entries(files).map(([file, info]): [string, RubyFile] => {
    const { shared, tests: read } = info;
    if (shared !== undefined && !file.endsWith("_spec.rb")) return [file, { ...info, tests: [] }];
    const examples = shared ? expandShared(read, shared, common) : read;
    const run = shared || MINITEST.test(file) ? examples : examples.filter((t) => !t.groups);
    const tests = run.map((test): RubyTest => {
      if (test.groups === undefined) return test;
      const titles = [...test.groups, test].filter(({ name }) => name !== "");
      const path = titles.map(({ name }) => name);
      const named = nameJoin === "leaf" ? [test] : titles;
      return {
        name: named.map(({ name }) => name).join(" "),
        line: test.line,
        interpolated: named.some(({ interpolated }) => interpolated),
        path,
        isNested: nameJoin !== "leaf",
      };
    });
    return [file, { ...info, tests }];
  });
  return Object.fromEntries(joined);
}

export function matchTests(
  tests: readonly RubyTest[],
  port: readonly TsTest[],
): { statuses: ItemResult["status"][]; extra: string[] } {
  const fullName = ({ groups, title }: TsTest): string =>
    groups === "" ? title : `${groups} ${title}`;
  const namesOf = (isNested: boolean): Set<string> =>
    new Set(
      tests
        .filter((t) => !t.interpolated && (t.isNested ?? false) === isNested)
        .map((t) => normalize(t.name)),
    );
  const [nested, flat] = [namesOf(true), namesOf(false)];
  const keyOf = (isOwnNested: boolean, name: string): string => `${isOwnNested} ${name}`;
  const byName = new Map<string, TsTest[]>();
  for (const t of [...port.filter((p) => !p.isPending), ...port.filter((p) => p.isPending)]) {
    const isOwnNested = nested.has(fullName(t));
    const key = keyOf(isOwnNested, isOwnNested ? fullName(t) : t.title);
    byName.set(key, [...(byName.get(key) ?? []), t]);
  }
  const statuses = tests.map(({ name, interpolated, isNested }): ItemResult["status"] => {
    if (interpolated) return "missing";
    const ported = byName.get(keyOf(isNested ?? false, normalize(name)))?.shift();
    return ported === undefined ? "missing" : ported.isPending ? "skipped" : "matched";
  });
  const patterns = tests.flatMap(({ name, interpolated, isNested, path = [name] }, i) => {
    if (!interpolated) return [];
    const [title, groups] = [path.at(-1)!, path.slice(0, -1).join(" ")].map(interpolationPattern);
    const isMatch = (t: TsTest): boolean =>
      title.test(t.title) && (!isNested || groups.test(t.groups));
    return [{ i, isMatch }];
  });
  type Pattern = (typeof patterns)[number];
  const free = port.filter((t) => !nested.has(fullName(t)) && !flat.has(t.title));
  const active = free.filter((t) => !t.isPending);
  const extra = active.filter((t) => !patterns.some(({ isMatch }) => isMatch(t)));
  const isAnyNested = tests.some((t) => t.isNested);
  const holders = new Map<TsTest, Pattern>();
  const claim = (pattern: Pattern, from: readonly TsTest[], seen = new Set<TsTest>()): boolean =>
    from.some((t) => {
      if (seen.has(t) || !pattern.isMatch(t)) return false;
      seen.add(t);
      const holder = holders.get(t);
      if (holder !== undefined && !claim(holder, from, seen)) return false;
      holders.set(t, pattern);
      return true;
    });
  const unmatched = patterns.filter((pattern) => !claim(pattern, active));
  for (const pattern of unmatched) claim(pattern, free);
  for (const [t, { i }] of holders) statuses[i] = t.isPending ? "skipped" : "matched";
  return { statuses, extra: [...new Set(extra.map((t) => (isAnyNested ? fullName(t) : t.title)))] };
}
