import { SURFACES } from "./config.js";
import { ParityError } from "./parity-error.js";
import { File } from "./sibling.js";

const USAGE = "usage: trails-parity init --rails <path> [--force]";

export interface AppLayout {
  surfaces: string[];
  notes: string[];
}

export async function detectLayout(rubyRoot: string): Promise<AppLayout> {
  const isDir = (name: string): Promise<boolean> =>
    File.isDirectoryAsync(File.join(rubyRoot, name));
  const isFile = (name: string): Promise<boolean> => File.isFileAsync(File.join(rubyRoot, name));
  const surfaces: string[] = [];
  const notes: string[] = [];
  if ((await isDir("app")) || (await isDir("lib"))) surfaces.push("api");
  if (await isDir("spec")) {
    notes.push(
      'spec/ found: the tests surface reads only Minitest, so it is off (RFC 0263, open question 2, "RSpec support")',
    );
  } else if (await isDir("test")) {
    surfaces.push("tests");
  }
  if (await isFile("db/schema.rb")) {
    surfaces.push("schema");
  } else if (await isFile("db/structure.sql")) {
    notes.push("db/structure.sql found: the schema surface reads only db/schema.rb, so it is off");
  }
  if (await isFile("Gemfile.lock")) {
    surfaces.push("deps");
  } else {
    notes.push("no Gemfile.lock found: the deps surface is off");
  }
  return { surfaces: surfaces.filter((name) => SURFACES.some((s) => s === name)), notes };
}

export function renderConfig(railsRoot: string, surfaces: readonly string[]): string {
  return `import { defineParityConfig } from "@blazetrails/app-parity";

export default defineParityConfig({
  rails: { root: ${JSON.stringify(railsRoot)} },
  port: { root: "." },
  surfaces: [${surfaces.map((s) => JSON.stringify(s)).join(", ")}],
});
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
  const { surfaces, notes } = await detectLayout(rubyRoot);
  if (surfaces.length === 0) {
    throw new ParityError(`${rubyRoot} has no app/, lib/, test/ or Gemfile.lock to compare`);
  }
  const file = File.join(cwd, "parity.config.ts");
  const source = renderConfig(rails, surfaces);
  const current = (await File.isExistAsync(file)) ? await File.readAsync(file) : null;
  if (current !== null && current !== source && !force) {
    throw new ParityError(`${file} exists and differs; pass --force to overwrite it`);
  }
  if (current !== source) await File.writeAsync(file, source);
  console.log(`${current === source ? "unchanged" : "wrote"} ${file}: ${surfaces.join(", ")}`);
  for (const note of notes) console.log(`  ${note}`);
  return 0;
}
