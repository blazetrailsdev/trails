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
}

export interface Example extends RubyTest {
  groups?: Title[];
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
    if (info.shared === undefined) return [file, info];
    if (!file.endsWith("_spec.rb")) return [file, { ...info, tests: [] }];
    const tests = expandShared(info.tests, info.shared, common).map((test): RubyTest => {
      const titles = [...(test.groups ?? []), test].filter(({ name }) => name !== "");
      const path = titles.map(({ name }) => name);
      const named = nameJoin === "leaf" ? [test] : titles;
      return {
        name: named.map(({ name }) => name).join(" "),
        line: test.line,
        interpolated: named.some(({ interpolated }) => interpolated),
        path,
      };
    });
    return [file, { ...info, tests }];
  });
  return Object.fromEntries(joined);
}

export function matchTests(
  tests: readonly RubyTest[],
  port: readonly TsTest[],
  isNested: boolean,
): { statuses: ItemResult["status"][]; extra: string[] } {
  const nameOf = ({ groups, title }: TsTest): string =>
    isNested && groups !== "" ? `${groups} ${title}` : title;
  const titled = (isPending: boolean): Set<string> =>
    new Set(port.filter((t) => t.isPending === isPending).map(nameOf));
  const [titles, pending] = [titled(false), titled(true)];
  const names = new Set(tests.filter((t) => !t.interpolated).map((t) => normalize(t.name)));
  const statuses = tests.map(({ name, interpolated }): ItemResult["status"] => {
    if (!interpolated && titles.has(normalize(name))) return "matched";
    return !interpolated && pending.has(normalize(name)) ? "skipped" : "missing";
  });
  const patterns = tests.flatMap(({ name, interpolated, path = [name] }, i) => {
    if (!interpolated) return [];
    const [title, groups] = [path.at(-1)!, path.slice(0, -1).join(" ")].map(interpolationPattern);
    const isMatch = (t: TsTest): boolean =>
      title.test(t.title) && (!isNested || groups.test(t.groups));
    return [{ i, isMatch, literal: name.split(INTERPOLATION).join("").length }];
  });
  patterns.sort((a, b) => b.literal - a.literal);
  const isUnnamed = (t: TsTest): boolean => !names.has(nameOf(t));
  const free = port.filter(isUnnamed).sort((a, b) => Number(a.isPending) - Number(b.isPending));
  const extra = free.filter((t) => !t.isPending && !patterns.some(({ isMatch }) => isMatch(t)));
  for (const { i, isMatch } of patterns) {
    const found = free.findIndex(isMatch);
    if (found !== -1) statuses[i] = free.splice(found, 1)[0].isPending ? "skipped" : "matched";
  }
  return { statuses, extra: [...new Set(extra.map(nameOf))] };
}
