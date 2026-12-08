import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import type { VirtualFs } from "./vfs.ts";

const DIST = "/dist/generators/";
function underDist(key: string): string {
  const at = key.indexOf(DIST);
  if (at < 0) throw new Error(`generator glob key outside ${DIST}: ${key}`);
  return key.slice(at + DIST.length);
}

const MODULES = import.meta.glob<Record<string, unknown>>(
  "../../trailties/dist/generators/**/*-generator.js",
);
const FILES = import.meta.glob<string>(
  [
    "../../trailties/dist/generators/**/templates/**",
    "../../trailties/dist/generators/**/USAGE*",
    "!**/*%*",
    "!../../trailties/dist/generators/trails/{app,plugin,generator}/**",
  ],
  { query: "?raw", import: "default" },
);

const LOADED = "__trailsGenerators";
const loaded: Record<string, Record<string, unknown>> = {};
Object.assign(globalThis, { [LOADED]: loaded });

const stubs = new Map<string, () => Promise<Record<string, unknown>>>();
let seated: Promise<string[]> | undefined;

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
  hiddenNamespaces(): string[];
  findByNamespace(name: string): Promise<GeneratorClass | null>;
};

export type GeneratorInfo = {
  name: string;
  group: string;
  hidden: boolean;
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
  const { Base } = await import("../../trailties/dist/generators/base.js");
  return seat(vfs, Base.baseRoot());
}

export async function generators(
  vfs: VirtualFs,
  trails: Parameters<typeof generate>[1],
): Promise<GeneratorInfo[]> {
  await ready(vfs, trails);
  const registry = trails.Generators!;
  const groups = await registry.sortedGroups();
  const list: GeneratorInfo[] = [];
  for (const [group, name] of groups.flatMap(([base, names]) => names.map((n) => [base, n]))) {
    const klass = await registry.findByNamespace(name);
    if (!klass) continue;
    list.push({
      name,
      group,
      hidden: registry.hiddenNamespaces().includes(name),
      description: (await klass.desc()) ?? "",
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
