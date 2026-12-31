import { candidatesFor, type RubyFile } from "./app-compare.js";
import { DATABASE_YML, schemaLevelOf } from "./databases.js";
import { roleOf, type ResolvedLevels } from "./levels.js";
import type { App } from "./load-config.js";
import { listed, type Report } from "./report.js";
import { Dir, File, globFiles } from "./sibling.js";

export interface SkippedMethod {
  name: string;
  rubyFile: string;
  line: number;
}

export const CONSIDERED = {
  globs: ["**/*.rb", "**/*.rake", "config/*.yml", "config/locales/**/*.yml"],
  except: ".git bin coverage log node_modules public sorbet storage tmp vendor".split(" "),
} as const;

export async function unreadFiles(
  { rubyRoot, levels }: Pick<App, "rubyRoot" | "levels">,
  rubyFiles: Readonly<Record<string, RubyFile>>,
): Promise<string[]> {
  const entries = (await Dir.childrenAsync(rubyRoot)).filter((e) => !CONSIDERED.except.includes(e));
  const globs = CONSIDERED.globs.flatMap((glob) =>
    glob.startsWith("**/") ? [glob.slice(3), ...entries.map((e) => `${e}/${glob}`)] : [glob],
  );
  const found = await Promise.all(globs.map((glob) => globFiles(rubyRoot, glob)));
  const databases = rubyFiles[DATABASE_YML]?.databases;
  return [...new Set(found.flat())]
    .filter((f) => !Object.hasOwn(rubyFiles, f) && schemaLevelOf(f, levels, databases) === "other")
    .sort();
}

export function skippedMethods(
  rubyFiles: Readonly<Record<string, RubyFile>>,
  levels: ResolvedLevels,
): SkippedMethod[] {
  return Object.entries(rubyFiles).flatMap(([rubyFile, { methods }]) => {
    if (roleOf(rubyFile, levels) === "tests") return [];
    return methods
      .filter((m) => candidatesFor(m).length === 0)
      .map((m) => ({
        name: `${m.owner}${m.singleton ? "." : "#"}${m.name}`,
        rubyFile,
        line: m.line,
      }));
  });
}

function counted(names: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => `${name} ${count}`);
}

export function unreadLines(
  name: string,
  { unread = [], skippedMethods: skipped = [] }: Pick<Report, "unread" | "skippedMethods">,
  isDetailed: boolean,
  isAll = false,
): string[] {
  const list = (lines: string[]): string[] => (isDetailed ? lines.map((l) => `      - ${l}`) : []);
  const directories = counted(unread.map((file) => File.dirname(file)));
  const names = counted(skipped.map((m) => /[#.](.+)$/.exec(m.name)![1]));
  return [
    ...(unread.length > 0
      ? [`${name} unread files: ${unread.length} (${listed(directories, isAll)})`]
      : []),
    ...list(unread),
    ...(skipped.length > 0
      ? [`${name} methods skipped by name: ${skipped.length} (${listed(names, isAll)})`]
      : []),
    ...list(skipped.map((m) => `${m.name} (${m.rubyFile}:${m.line})`)),
  ];
}
