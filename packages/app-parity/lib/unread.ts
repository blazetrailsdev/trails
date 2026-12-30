import { candidatesFor, type RubyFile } from "./app-compare.js";
import { DATABASE_YML, schemaLevelOf } from "./databases.js";
import { roleOf, type ResolvedLevels } from "./levels.js";
import type { App } from "./load-config.js";
import type { Report } from "./report.js";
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
  const entries = (await Dir.childrenAsync(rubyRoot)).filter(
    (entry) => !entry.startsWith(".") && !CONSIDERED.except.includes(entry),
  );
  const globs = CONSIDERED.globs.flatMap((glob) =>
    glob.startsWith("**/") ? [glob.slice(3), ...entries.map((e) => `${e}/${glob}`)] : [glob],
  );
  const found = await Promise.all(globs.map((glob) => globFiles(rubyRoot, glob)));
  const { databases } = rubyFiles[DATABASE_YML] ?? {};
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
      .map(({ owner, singleton, name, line }) => {
        return { name: `${owner}${singleton ? "." : "#"}${name}`, rubyFile, line };
      });
  });
}

function counted(names: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => `${name} ${count}`).join(", ");
}

export function unreadLines(
  name: string,
  { unread = [], skippedMethods: skipped = [] }: Pick<Report, "unread" | "skippedMethods">,
  isDetailed: boolean,
): string[] {
  const list = (lines: string[]): string[] => (isDetailed ? lines.map((l) => `      - ${l}`) : []);
  const directories = counted(unread.map((file) => File.dirname(file)));
  const names = counted(skipped.map((m) => /[#.](.+)$/.exec(m.name)![1]));
  return [
    ...(unread.length > 0 ? [`${name} unread files: ${unread.length} (${directories})`] : []),
    ...list(unread),
    ...(skipped.length > 0
      ? [`${name} methods skipped by name: ${skipped.length} (${names})`]
      : []),
    ...list(skipped.map((m) => `${m.name} (${m.rubyFile}:${m.line})`)),
  ];
}
