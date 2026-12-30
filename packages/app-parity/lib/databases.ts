import { LEVEL_TABLE, isPathMatch, levelOf, type Level, type ResolvedLevels } from "./levels.js";
import { File, globFiles } from "./sibling.js";

export const DATABASE_YML = "config/database.yml";

export interface DatabaseRow {
  name: string;
  primary: boolean;
  adapter?: string;
  migrationsPaths: string[];
  dumps: string[];
  given: string[];
  erb: Record<string, number>;
}

export interface Database {
  name: string;
  adapter?: string;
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
  environments: Record<string, DatabaseRow[]> | string | undefined,
  { databases = {} }: ResolvedLevels["schema"],
): Promise<Databases | undefined> {
  if (environments === undefined) return undefined;
  if (typeof environments === "string") {
    return { configs: null, problems: [`${DATABASE_YML} cannot be read: ${environments}`] };
  }
  const found = await globFiles(rubyRoot, "config/environments/*.rb");
  const names = new Set([...ENVIRONMENTS, ...found.map((file) => File.basename(file, ".rb"))]);
  const read = Object.entries(environments).filter(([name]) => names.has(name));
  const problem = `${DATABASE_YML} names no environment, so databases are read by file name`;
  if (read.length === 0) return { configs: null, problems: [problem] };
  const merged = new Map<string, Database>();
  const problems = new Set<string>();
  const rows = read
    .flatMap(([, own]) => own)
    .map((row) => {
      const isPrimary = row.primary && !Object.hasOwn(databases, row.name);
      return { ...row, key: isPrimary ? "primary" : row.name };
    });
  const isCertain = (key: string, decided: string) =>
    rows.some((r) => r.key === key && r.given.includes(decided));
  for (const { name, key, adapter, migrationsPaths, dumps, erb } of rows) {
    for (const [decidedKey, line] of Object.entries(erb)) {
      if (isCertain(key, decidedKey)) continue;
      const whole = {
        name: "the name of a database",
        database: `whether there is a database ${name}`,
      };
      const decided = whole[decidedKey as "name" | "database"] ?? `${decidedKey} of ${name}`;
      problems.add(`ERB decides ${decided} (${DATABASE_YML}:${line})`);
    }
    if ("name" in erb || "database" in erb) continue;
    const known = merged.get(key);
    merged.set(key, {
      name: key,
      adapter: known?.adapter ?? adapter,
      migrationsPaths: [...new Set([...(known?.migrationsPaths ?? []), ...migrationsPaths])],
      dumps: [...new Set([...(known?.dumps ?? []), ...dumps])],
    });
  }
  return { configs: [...merged.values()], problems: [...problems] };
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
  return isNamed || file === DATABASE_YML ? "schema" : levelOf(file, levels);
}
