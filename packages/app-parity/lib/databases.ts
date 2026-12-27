import { LEVEL_TABLE, isPathMatch, levelOf, type Level, type ResolvedLevels } from "./levels.js";
import { File, globFiles } from "./sibling.js";

export const DATABASE_YML = "config/database.yml";

export interface DatabaseRow {
  name: string;
  primary: boolean;
  migrationsPaths: string[];
  dumps: string[];
  erb: Record<string, number>;
}

export interface Database {
  name: string;
  migrationsPaths: string[];
  dumps: string[];
}

export interface Databases {
  configs: Database[] | null;
  problems: string[];
}

const ENVIRONMENTS = ["", "development", "test", "production"];

const plain = (path: string): string => path.replace(/[-_]/g, "").toLowerCase();

const isWithin = (path: string, file: string): boolean => plain(file).startsWith(`${plain(path)}/`);

export async function mergeDatabases(
  rubyRoot: string,
  environments: Record<string, DatabaseRow[]> | string,
  { databases = {} }: ResolvedLevels["schema"],
): Promise<Databases> {
  if (typeof environments === "string") {
    return { configs: null, problems: [`${DATABASE_YML} cannot be read: ${environments}`] };
  }
  const found = await globFiles(rubyRoot, "config/environments/*.rb");
  const names = new Set([...ENVIRONMENTS, ...found.map((file) => File.basename(file, ".rb"))]);
  const rows = Object.entries(environments).flatMap(([name, own]) => (names.has(name) ? own : []));
  const merged = new Map<string, Database>();
  const problems = new Set<string>();
  for (const { name, primary, migrationsPaths, dumps, erb } of rows) {
    for (const [key, line] of Object.entries(erb)) {
      const decided = key === "name" ? "the name of a database" : `${key} of ${name}`;
      problems.add(`ERB decides ${decided} (${DATABASE_YML}:${line})`);
    }
    if (Object.hasOwn(erb, "name")) continue;
    const key = primary && !Object.hasOwn(databases, name) ? "primary" : name;
    const known = merged.get(key);
    merged.set(key, {
      name: key,
      migrationsPaths: [...new Set([...(known?.migrationsPaths ?? []), ...migrationsPaths])],
      dumps: [...new Set([...(known?.dumps ?? []), ...dumps])],
    });
  }
  return { configs: rows.length > 0 ? [...merged.values()] : null, problems: [...problems] };
}

export function migrationsDatabase(file: string, databases?: Databases): Database | undefined {
  const owners = (databases?.configs ?? []).flatMap((database) =>
    database.migrationsPaths
      .filter((path) => isWithin(path, file))
      .map((path) => ({ database, depth: path.length })),
  );
  return owners.sort((a, b) => b.depth - a.depth)[0]?.database;
}

export function dumpDatabase(file: string, databases?: Databases): Database | undefined {
  return databases?.configs?.find(({ dumps }) => dumps.includes(file));
}

export function isSchemaFile(file: string, levels: ResolvedLevels, databases?: Databases): boolean {
  if (!databases?.configs) return true;
  if (migrationsDatabase(file, databases) || dumpDatabase(file, databases)) return true;
  const { paths } = LEVEL_TABLE.schema;
  return levels.schema.paths.some((glob) => !paths.includes(glob) && isPathMatch(glob, file));
}

export function schemaLevelOf(file: string, levels: ResolvedLevels, databases?: Databases): Level {
  const isNamed = migrationsDatabase(file, databases) ?? dumpDatabase(file, databases);
  return isNamed ? "schema" : levelOf(file, levels);
}
