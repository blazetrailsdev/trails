import {
  extractRuby,
  namesOf,
  openCache,
  readCalls,
  requireManifest,
  rubyTestFileToTs,
} from "./app-compare.js";
import { rubyFileToTs } from "./conventions.js";
import { levelOf } from "./levels.js";
import type { App } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import { Resolver, readReadiness } from "./readiness.js";
import { isLeftOut, scaffoldFiles } from "./scaffold.js";
import { File } from "./sibling.js";

export function portOrder(
  nodes: readonly string[],
  needsOf: (node: string) => readonly string[],
): string[][] {
  const groups: string[][] = [];
  const indexes = new Map<string, number>();
  const stack: string[] = [];
  const visit = (node: string): number => {
    const index = indexes.size;
    let low = index;
    indexes.set(node, index);
    stack.push(node);
    for (const next of needsOf(node)) {
      if (!nodes.includes(next)) continue;
      const known = indexes.get(next);
      if (known === undefined) low = Math.min(low, visit(next));
      else if (stack.includes(next)) low = Math.min(low, known);
    }
    if (low === index) groups.push(stack.splice(stack.indexOf(node)));
    return low;
  };
  for (const node of nodes) if (!indexes.has(node)) visit(node);
  return groups;
}

function nameOf(file: string, names: readonly string[]): string {
  const path = file.replaceAll("_", "");
  const own = names.find((n) => path.endsWith(`/${n.replaceAll("::", "/").toLowerCase()}.rb`));
  return own ?? names[0] ?? File.basename(file, ".rb");
}

export async function readPlan(app: App) {
  const rails = await requireManifest(app);
  const cache = await openCache(app);
  const rubyFiles = await extractRuby(app, cache);
  const calls = await readCalls(app, cache);
  await cache.save();
  const names = await namesOf(rubyFiles);
  const resolver = new Resolver(rails.entities, calls, names);
  const files = Object.keys(calls).filter(
    (file) => levelOf(file, app.levels) === "models" && !isLeftOut(file, app.levels),
  );
  const dependencies = new Map(
    files.map((f) => [f, resolver.modelsOf(f).map((name) => resolver.dependencies(name))]),
  );
  const needed = (file: string) => dependencies.get(file)!.flatMap((d) => d.needed);
  const all = (file: string) => dependencies.get(file)!.flatMap((d) => d.needed.concat(d.through));
  const stubs = await scaffoldFiles(app, rubyFiles);
  const unported = readReadiness(app.levels, rails, calls, names).levels.models?.unported ?? [];
  const modelFor = (rubyFile: string) => {
    const test = rubyFile.replace(/^app\/(.*)\.rb$/, "test/$1_test.rb");
    const targets = [rubyFileToTs(rubyFile), ...rubyTestFileToTs(test)];
    return {
      name: nameOf(rubyFile, resolver.modelsOf(rubyFile)),
      rubyFile,
      stubs: targets.filter((file) => Object.hasOwn(stubs, file)),
      unported: unported.flatMap(({ name, at, sites }) => {
        const own = sites.filter((site) => site.startsWith(`${rubyFile}:`));
        return own.length > 0 ? [{ name, at, sites: own }] : [];
      }),
    };
  };
  const steps = portOrder(files, all).map((group) => portOrder(group, needed).flat().map(modelFor));
  return { rails: rails.version, steps };
}

export async function plan(app: App, args: readonly string[]): Promise<number> {
  if (args.length > 0) throw new ParityError(`unknown argument ${args[0]}`);
  if (!(await File.isDirectoryAsync(app.rubyRoot))) {
    throw new ParityError(`the Rails app ${app.rubyRoot} is not a directory`);
  }
  const { rails, steps } = await readPlan(app);
  const size = `${steps.flat().length} models in ${steps.length} steps`;
  console.log(`${app.name} port order: ${size}, against Rails ${rails}`);
  for (const [i, models] of steps.entries()) {
    const title = models.map((model) => model.name).join(", ");
    const isGroup = models.length > 1;
    console.log(`${`${i + 1}.`.padStart(5)} ${isGroup ? "port together: " : ""}${title}`);
    for (const { name: model, rubyFile, stubs, unported } of models) {
      if (isGroup) console.log(`        ${model}`);
      const lines = stubs.map((file) => `write ${file}`);
      if (lines.length === 0) lines.push(`${rubyFile} has its files`);
      lines.push(...unported.map((u) => `unported ${u.name} (${u.at}): ${u.sites.join(", ")}`));
      for (const line of lines) console.log(`${isGroup ? "  " : ""}        ${line}`);
    }
  }
  return 0;
}
