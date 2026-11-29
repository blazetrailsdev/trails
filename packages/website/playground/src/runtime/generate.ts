import { LOAD_PATH } from "@blazetrails/ruby-compat";
import type { VirtualFs } from "./vfs.ts";

const DIST = "/dist/generators/";
function underDist(key: string): string {
  const at = key.indexOf(DIST);
  if (at < 0) throw new Error(`generator glob key outside ${DIST}: ${key}`);
  return key.slice(at + DIST.length);
}

const MODULES = import.meta.glob<Record<string, unknown>>(
  "../../../../../packages/trailties/dist/generators/**/*-generator.js",
);
const FILES = import.meta.glob<string>(
  [
    "../../../../../packages/trailties/dist/generators/**/templates/**",
    "../../../../../packages/trailties/dist/generators/**/USAGE*",
    "!**/*%*",
    "!../../../../../packages/trailties/dist/generators/trails/{app,plugin,generator}/**",
  ],
  { query: "?raw", import: "default" },
);

/** The global a served generator module reads its exports from. */
const LOADED = "__trailsGenerators";
const loaded: Record<string, Record<string, unknown>> = {};
Object.assign(globalThis, { [LOADED]: loaded });

const stubs = new Map<string, () => Promise<Record<string, unknown>>>();
let seated: Promise<string[]> | undefined;

/**
 * Seats trailties' generators in the virtual filesystem where Thor and
 * `Generators.lookup` look for them. A generator's templates and USAGE go
 * under `Base.baseRoot()`, the directory its `default_source_root` walks
 * from; its module goes under a `$LOAD_PATH` entry, as a file the runtime
 * answers with the bundled module's exports, so a generator is one class
 * whichever way it is reached. Answers the prefixes it seated.
 */
function seat(vfs: VirtualFs, root: string): Promise<string[]> {
  return (seated ??= (async () => {
    const loadDir = root.slice(0, root.lastIndexOf("/")) || "/";
    const lib = `${loadDir === "/" ? "" : loadDir}/generators/`;
    if (!LOAD_PATH.includes(loadDir)) LOAD_PATH.unshift(loadDir);
    for (const [key, load] of Object.entries(MODULES)) {
      const path = `${lib}${underDist(key)}`;
      vfs.write(path, "", false);
      stubs.set(path, load);
    }
    await Promise.all(
      Object.entries(FILES).map(async ([key, load]) => {
        const path = `${root}/${underDist(key)}`;
        vfs.write(path, await load(), false);
        if (path.endsWith(".tt.js")) vfs.write(path.slice(0, -3), "", false);
      }),
    );
    return [`${root}/`, lib];
  })());
}

/** The module source for a seated generator file, or `null` for any other path. */
export async function generatorModule(path: string): Promise<string | null> {
  const load = stubs.get(path);
  if (!load) return null;
  const mod = (loaded[path] ??= await load());
  const read = `globalThis[${JSON.stringify(LOADED)}][${JSON.stringify(path)}]`;
  return Object.keys(mod)
    .map((name) => `export const ${name} = ${read}[${JSON.stringify(name)}];`)
    .join("\n");
}

type Argument = {
  name: string;
  description: string | null;
  required: unknown;
  type: string;
  banner: string | null;
};
type Option = Argument & { default: unknown; hide: unknown; switchName: string };
type GeneratorClass = {
  desc(): Promise<string | null> | string | null;
  arguments(): Argument[];
  classOptions(): Record<string, Option>;
};
type Generators = {
  invoke(namespace: string, args: string[], config: { behavior: "invoke" }): Promise<void>;
  sortedGroups(): Promise<Array<[string, string[]]>>;
  findByNamespace(name: string): Promise<GeneratorClass | null>;
};

/** A generator as the Generate dialog shows it: what `bin/trails generate --help` and `<name> --help` print. */
export type GeneratorInfo = {
  name: string;
  description: string;
  arguments: { name: string; banner: string; description: string; required: boolean }[];
  options: {
    name: string;
    switch: string;
    type: string;
    description: string;
    default: unknown;
  }[];
};
type Application = { loadGenerators(): Promise<unknown> };

let loading: Promise<unknown> | undefined;

async function ready(vfs: VirtualFs, trails: Parameters<typeof generate>[1]): Promise<string[]> {
  await (loading ??= trails.application.loadGenerators());
  const { Base } = await import("../../../../../packages/trailties/dist/generators/base.js");
  return seat(vfs, Base.baseRoot());
}

/**
 * Every generator `bin/trails generate` lists, in its order, with the
 * arguments and class options its Thor definition declares.
 */
export async function generators(
  vfs: VirtualFs,
  trails: Parameters<typeof generate>[1],
): Promise<GeneratorInfo[]> {
  await ready(vfs, trails);
  const registry = trails.Generators!;
  const names = (await registry.sortedGroups()).flatMap(([, namespaces]) => namespaces);
  const list: GeneratorInfo[] = [];
  for (const name of names) {
    const klass = await registry.findByNamespace(name);
    if (!klass) continue;
    list.push({
      name,
      description: ((await klass.desc()) ?? "").replace(/^Description:\s*/, "").trim(),
      arguments: klass.arguments().map((a) => ({
        name: a.name,
        banner: a.banner ?? a.name.toUpperCase(),
        description: a.description ?? "",
        required: Boolean(a.required),
      })),
      options: Object.values(klass.classOptions())
        .filter((o) => !o.hide)
        .map((o) => ({
          name: o.name,
          switch: o.switchName,
          type: o.type,
          description: o.description ?? "",
          default: o.default ?? null,
        })),
    });
  }
  return list;
}

/**
 * Runs `bin/trails generate <args>` against the virtual filesystem and
 * answers every app file it wrote, with `null` for one it removed.
 */
export async function generate(
  vfs: VirtualFs,
  trails: { Generators?: Generators; application: Application },
  args: string[],
): Promise<Record<string, string | null>> {
  const generators = trails.Generators!;
  const skip = [...(await ready(vfs, trails)), "/tmp/", "/log/", "/node_modules/"];
  const before = vfs.files();
  const [namespace, ...rest] = args;
  const cwd = vfs.cwd;
  try {
    await generators.invoke(namespace, rest, { behavior: "invoke" });
  } finally {
    vfs.cwd = cwd;
  }
  const after = vfs.files();
  const written: Record<string, string | null> = {};
  for (const path of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const data = after[path];
    if (before[path] === data || skip.some((prefix) => path.startsWith(prefix))) continue;
    written[path] =
      data === undefined ? null : typeof data === "string" ? data : new TextDecoder().decode(data);
  }
  return written;
}
