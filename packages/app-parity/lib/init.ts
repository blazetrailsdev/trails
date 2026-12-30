import { LEVELS, LEVEL_TABLE, isPathMatch, type Level, type SurfaceAlias } from "./levels.js";
import { ParityError } from "./parity-error.js";
import { File, globFiles } from "./sibling.js";

const USAGE = "usage: trails-parity init --rails <path> [--force]";

type Paths = Partial<Record<Level, string[]>>;

export interface AppLayout {
  surfaces: SurfaceAlias[];
  paths: Paths;
  notes: string[];
}

const NESTED = (["models", "controllers", "views", "jobs", "tests"] as const).flatMap((level) =>
  LEVEL_TABLE[level].paths.map((glob) => ({ level, glob })),
);

const JOBS = /^app\/(workers|sidekiq)\//;

async function detectPaths(rubyRoot: string): Promise<{ paths: Paths; other: string[] }> {
  const files = await globFiles(rubyRoot, "{app,{engines,packs}/*/{app,lib,test,spec}}/**/*");
  const added: Partial<Record<Level, Set<string>>> = {};
  const other = new Set<string>();
  const nested = files.flatMap((f) => /^(?:engines|packs)\/[^/]+\/(?=app\/)/.exec(f)?.[0] ?? []);
  const roots = new Set(nested);
  for (const file of files) {
    const [, root = "", own] = /^((?:engines|packs)\/[^/]+\/)?(.+)$/.exec(file)!;
    if (root !== "" && !roots.has(root)) continue;
    const add = (level: Level, glob: string) =>
      (added[level] ??= new Set()).add(root.replace(/[^/]+\/$/, "*/") + glob);
    const claim = NESTED.find(({ glob }) => isPathMatch(glob, own));
    const directory = /^(app\/[^/]+|lib)\//.exec(own)?.[1];
    if (claim !== undefined) {
      if (root !== "") add(claim.level, claim.glob);
    } else if (directory !== undefined && own.endsWith(".rb")) {
      if (JOBS.test(own)) add("jobs", `${directory}/**`);
      else if (root !== "") add("other", `${directory}/**`);
      if (directory !== "lib" && !JOBS.test(own)) other.add(`${root}${directory}`);
    }
  }
  const paths = LEVELS.flatMap((level): [Level, string[]][] => {
    const globs = added[level];
    return globs ? [[level, [...LEVEL_TABLE[level].paths, ...[...globs].sort()]]] : [];
  });
  return { paths: Object.fromEntries(paths), other: [...other].sort() };
}

export async function detectLayout(rubyRoot: string): Promise<AppLayout> {
  const isDir = (name: string) => File.isDirectoryAsync(File.join(rubyRoot, name));
  const isFile = (name: string) => File.isFileAsync(File.join(rubyRoot, name));
  const { paths, other } = await detectPaths(rubyRoot);
  const surfaces: SurfaceAlias[] = [];
  const notes: string[] = [];
  if ((await isDir("app")) || (await isDir("lib")) || paths.other) surfaces.push("api");
  if ((await isDir("app/models")) || paths.models) surfaces.push("models");
  if ((await isDir("test")) || (await isDir("spec")) || paths.tests) surfaces.push("tests");
  const isRubyDump = await isFile("db/schema.rb");
  const isSqlDump = !isRubyDump && (await isFile("db/structure.sql"));
  if (isRubyDump || isSqlDump || (await isDir("db/migrate"))) surfaces.push("schema");
  if (isSqlDump) {
    notes.push("db/structure.sql found: the dump itself is not compared yet, the migrations are");
  }
  if (await isFile("Gemfile.lock")) {
    surfaces.push("deps");
  } else {
    notes.push("no Gemfile.lock found: the deps surface is off");
  }
  if (other.length > 0) notes.push(`counted in the other level: ${other.join(", ")}`);
  return { surfaces, paths, notes };
}

export function renderConfig(railsRoot: string, surfaces: readonly string[], paths: Paths): string {
  const levels = Object.entries(paths).map(([level, globs]) => {
    const lines = globs.map((glob) => `        ${JSON.stringify(glob)},\n`).join("");
    return `    ${level}: {\n      paths: [\n${lines}      ],\n    },\n`;
  });
  return `import { defineParityConfig } from "@blazetrails/app-parity";

export default defineParityConfig({
  rails: { root: ${JSON.stringify(railsRoot)} },
  port: { root: "." },
  surfaces: [${surfaces.map((s) => JSON.stringify(s)).join(", ")}],
${levels.length > 0 ? `  levels: {\n${levels.join("")}  },\n` : ""}});
`;
}

function parseArgs(args: readonly string[]): { rails: string; force: boolean } {
  let rails: string | undefined;
  let force = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--force") force = true;
    else if (args[i] === "--rails") rails = args[++i];
    else if (args[i].startsWith("--rails=")) rails = args[i].slice("--rails=".length);
    else throw new ParityError(`unknown argument ${args[i]}; ${USAGE}`);
  }
  if (!rails || rails.startsWith("--")) throw new ParityError(USAGE);
  return { rails, force };
}

export async function init(cwd: string, args: readonly string[]): Promise<number> {
  const { rails, force } = parseArgs(args);
  const rubyRoot = File.expandPath(rails, cwd);
  if (!(await File.isDirectoryAsync(rubyRoot))) {
    throw new ParityError(`the Rails app ${rubyRoot} is not a directory`);
  }
  const { surfaces, paths, notes } = await detectLayout(rubyRoot);
  if (surfaces.length === 0) {
    throw new ParityError(`${rubyRoot} has no app/, lib/, test/, spec/ or Gemfile.lock to compare`);
  }
  const file = File.join(cwd, "parity.config.ts");
  const source = renderConfig(rails, surfaces, paths);
  const current = (await File.isExistAsync(file)) ? await File.readAsync(file) : null;
  if (current !== null && current !== source && !force) {
    throw new ParityError(`${file} exists and differs; pass --force to overwrite it`);
  }
  if (current !== source) await File.writeAsync(file, source);
  console.log(`${current === source ? "unchanged" : "wrote"} ${file}: ${surfaces.join(", ")}`);
  for (const note of notes) console.log(`  ${note}`);
  return 0;
}
