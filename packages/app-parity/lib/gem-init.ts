import { extractRuby, rubyTestFileToTs, runRuby, type RubyFile } from "./app-compare.js";
import { rubyFileToTs } from "./conventions.js";
import { parseLockfile, type LockedGem } from "./deps.js";
import { resolveLevels, roleOf } from "./levels.js";
import type { App } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import { scaffoldFiles, testPaths, writeFiles } from "./scaffold.js";
import { File, getFs, globFiles } from "./sibling.js";
import { generateStubContent, type StubbedTest } from "./test-compare/stubs.js";

interface Pin {
  ref: string;
  sha: string;
}

type Files = Record<string, string>;

const SOURCES_LOCK = "vendor/sources.lock.json";

const DEV_DEPENDENCIES = ["typescript", "vitest"];

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

async function readJson<T>(file: string, missing: T): Promise<T> {
  return (await File.isFileAsync(file)) ? (JSON.parse(await File.readAsync(file)) as T) : missing;
}

async function lockedGem(app: App, name: string): Promise<LockedGem & { ref: string }> {
  const lockfile = File.join(app.rubyRoot, "Gemfile.lock");
  if (!(await File.isFileAsync(lockfile))) throw new ParityError(`${lockfile} does not exist`);
  const gem = parseLockfile(await File.readAsync(lockfile)).gems.get(name);
  if (gem === undefined) throw new ParityError(`${lockfile} locks no gem named ${name}`);
  if (gem.type === "PATH") {
    throw new ParityError(`${name} is a path gem: its source is ${gem.remotes[0]} in the app`);
  }
  const ref = (gem.type === "GIT" ? gem.revision : gem.version) ?? "";
  if (![name, ref].every((part) => /^\w[\w.-]*$/.test(part))) {
    throw new ParityError(`${lockfile} locks ${name} at "${ref}", which is not a version`);
  }
  return { ...gem, ref };
}

async function vendorGem(app: App, name: string): Promise<{ pin: Pin; dir: string }> {
  const { ref, version, type, remotes, revision = null } = await lockedGem(app, name);
  const dir = File.join("vendor", name, ref);
  const target = File.join(app.tsRoot, dir);
  const file = File.join(app.tsRoot, SOURCES_LOCK);
  const { sources } = await readJson<{ sources: Record<string, Pin> }>(file, { sources: {} });
  const recorded = Object.hasOwn(sources, name) && sources[name].ref === ref ? sources[name] : null;
  if (recorded && (await File.isDirectoryAsync(target))) return { pin: recorded, dir };
  const script = File.join(import.meta.dirname, "fetch-gem.rb");
  const gem = { name, version, type, remotes, revision, target, sha: recorded?.sha ?? null };
  const run =
    'require "json"; load ARGV.shift; print GemFetch.run(**JSON.parse($stdin.read, symbolize_names: true))';
  const sha = await runRuby("ruby", run, [script], JSON.stringify(gem));
  console.log(`fetched ${dir}`);
  const pin = { ref, sha };
  if (!recorded) {
    const all = Object.entries({ ...sources, [name]: pin }).sort(([a], [b]) => (a < b ? -1 : 1));
    await File.writeAsync(file, json({ sources: Object.fromEntries(all) }));
  }
  return { pin, dir };
}

async function stubFiles(
  rubyRoot: string,
  tsRoot: string,
): Promise<{ code: Files; tests: Files; hasTests: boolean }> {
  const levels = resolveLevels();
  const all = await extractRuby({ rubyRoot, levels });
  const rubyFiles = Object.entries(all).filter(([file]) => !file.includes("/templates/"));
  const isTest = ([file]: [string, RubyFile]): boolean => roleOf(file, levels) === "tests";
  const written = Object.fromEntries(rubyFiles.filter((entry) => !isTest(entry)));
  const app: App = { name: File.basename(tsRoot), rubyRoot, tsRoot, levels };
  const suites = rubyFiles.filter((entry) => isTest(entry) && entry[1].tests.length > 0);
  const stubs: Record<string, StubbedTest[]> = {};
  for (const [file, info] of suites) {
    const targets = rubyTestFileToTs(file, all);
    const isPresent = targets.map((target) => File.isExistAsync(File.join(tsRoot, target)));
    if ((await Promise.all(isPresent)).some(Boolean)) continue;
    const cases = testPaths(info).map((path) => ({
      ancestors: path.slice(0, -1),
      description: path.at(-1)!,
    }));
    (stubs[targets[0]] ??= []).push(...cases);
  }
  return {
    code: await scaffoldFiles(app, written),
    tests: Object.fromEntries(
      Object.entries(stubs).map(([file, cases]) => [file, generateStubContent(cases)]),
    ),
    hasTests: suites.length > 0,
  };
}

async function renderPackage(app: App, gem: string, pin: Pin, root: string): Promise<string> {
  type Manifest = Partial<Record<"dependencies" | "devDependencies", Record<string, string>>>;
  const own = await readJson<Manifest>(File.join(app.tsRoot, "package.json"), {});
  const versions = { ...own.dependencies, ...own.devDependencies };
  const { version } = await readJson(File.join(import.meta.dirname, "../package.json"), {
    version: "*",
  });
  const written = await globFiles(root, "{app,lib}/**/*.ts");
  const sources = await Promise.all(written.map((file) => File.readAsync(File.join(root, file))));
  const imported = sources.flatMap((source) =>
    [...source.matchAll(/^(?:import|export|\}) .*["'](@blazetrails\/[^/"']+)/gm)].map(
      ([, name]) => name,
    ),
  );
  const pinned = (names: Iterable<string>, missing: string) =>
    Object.fromEntries([...names].sort().map((name) => [name, versions[name] ?? missing]));
  const entry = [gem, gem.replaceAll("-", "/")]
    .map((path) => rubyFileToTs(`lib/${path}.rb`))
    .find((file) => written.includes(file));
  return json({
    name: packageName(gem),
    version: "0.1.0",
    private: true,
    type: "module",
    exports: { ...(entry && { ".": `./${entry}` }), "./*": "./lib/*.ts" },
    dependencies: pinned(new Set(imported), version),
    devDependencies: pinned(DEV_DEPENDENCIES, "*"),
    mirrors: [{ source: gem, ...pin }],
  });
}

function renderParityConfig(gem: string, { ref }: Pin, dir: string, rubyRoot: string): string {
  const unit = {
    name: packageName(gem),
    tsRoot: `${dir}/lib`,
    testRoot: `${dir}/test/`,
    rubyRoot: `${rubyRoot}/lib`,
  };
  const fields = Object.entries(unit).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  return `export default {
  sources: [{ name: ${JSON.stringify(gem)}, version: ${JSON.stringify(ref)} }],
  units: [
    {
${fields.map((field) => `      ${field},\n`).join("")}    },
  ],
};
`;
}

const TSCONFIG = {
  compilerOptions: {
    target: "ES2022",
    lib: ["ES2022", "ESNext.Temporal"],
    module: "Node16",
    moduleResolution: "Node16",
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    rewriteRelativeImportExtensions: true,
    erasableSyntaxOnly: true,
    types: [],
    outDir: "dist",
  },
  include: ["app", "lib", "test"],
};

const packageName = (gem: string): string => gem.replaceAll("_", "-").toLowerCase();

export async function gemInit(app: App, args: readonly string[]): Promise<number> {
  const [gem, ...rest] = args;
  if (gem === undefined || gem.startsWith("-") || rest.length > 0) {
    throw new ParityError("usage: trails-parity gem init <gem>");
  }
  const { pin, dir: vendored } = await vendorGem(app, gem);
  const [spec] = await globFiles(File.join(app.tsRoot, vendored), `{,*/}${gem}.gemspec`);
  const rubyRoot = spec?.includes("/") ? File.join(vendored, File.dirname(spec)) : vendored;
  const dir = File.join("packages", packageName(gem));
  const root = File.join(app.tsRoot, dir);
  const { code, tests, hasTests } = await stubFiles(File.join(app.tsRoot, rubyRoot), root);
  const files: Files = {
    "parity.config.ts": renderParityConfig(gem, pin, dir, rubyRoot),
    "tsconfig.json": json(TSCONFIG),
    ...code,
    ...tests,
  };
  const isMissing = async (file: string) => !(await File.isExistAsync(File.join(root, file)));
  for (const file of Object.keys(files)) {
    if (!(await isMissing(file))) delete files[file];
  }
  await getFs().mkdir?.(root, { recursive: true });
  await writeFiles(root, files);
  if (await isMissing("package.json")) {
    files["package.json"] = await renderPackage(app, gem, pin, root);
    await writeFiles(root, { "package.json": files["package.json"] });
  }
  console.log(`${dir}: ${Object.keys(files).length} file(s) written for ${gem} ${pin.ref}`);
  const { mirrors = [] } = await readJson<{ mirrors?: (Pin & { source: string })[] }>(
    File.join(root, "package.json"),
    {},
  );
  const mirrored = mirrors.find(({ source }) => source === gem);
  if (mirrored?.ref !== pin.ref) {
    const at = mirrored === undefined ? "does not mirror it" : `mirrors ${mirrored.ref}`;
    const entry = JSON.stringify({ source: gem, ...pin });
    console.log(`  package.json was kept, and ${at}: its mirrors entry needs ${entry}`);
    console.log(`  parity.config.ts needs version ${pin.ref} and rubyRoot ${rubyRoot}/lib`);
  }
  if (!hasTests)
    console.log(
      "  no tests stubbed: the source has no Minitest or RSpec tests under test/ or spec/",
    );
  if (!Object.hasOwn(app.levels.gems.localPackages ?? {}, gem)) {
    const entry = JSON.stringify({ [gem]: dir });
    console.log(`  to count it as ported, set levels.gems.localPackages to ${entry}`);
  }
  return 0;
}
