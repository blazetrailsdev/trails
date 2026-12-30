import {
  extractRuby,
  openCache,
  readCalls,
  requireManifest,
  rubyTestFileToTs,
} from "./app-compare.js";
import { rubyFileToTs } from "./conventions.js";
import { levelOf } from "./levels.js";
import type { App } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import { printRails } from "./rails-version.js";
import { Resolver, readReadiness, type Dependency } from "./readiness.js";
import { isLeftOut, scaffoldFiles } from "./scaffold.js";
import { File } from "./sibling.js";

const LARGE_STEP = 10;

export interface Link {
  name: string;
  at: string;
}

type Edge = Dependency & { from: string; link?: Dependency["link"] & Link };

const RANKS = ["belongs_to", "include"];

const rankOf = ({ link }: Edge): number =>
  link!.through === undefined ? RANKS.indexOf(link!.macro) : RANKS.length;

function groupBy(edges: readonly Edge[], keyOf: (edge: Edge) => string): Map<string, Edge[]> {
  const groups = new Map<string, Edge[]>();
  for (const edge of edges) {
    const key = keyOf(edge);
    const group = groups.get(key);
    if (group) group.push(edge);
    else groups.set(key, [edge]);
  }
  return groups;
}

function orderBy(files: string[], edges: readonly Edge[]): string[][] {
  const byFile = groupBy(edges, ({ from }) => from);
  return portOrder(files, (file) => (byFile.get(file) ?? []).map((edge) => edge.file));
}

export function looseLinks(
  files: string[],
  edges: readonly Edge[],
): { links: Link[]; kept: Edge[] } {
  const isSplit = (some: readonly Edge[]): boolean =>
    orderBy(files, some).every((group) => group.length <= LARGE_STEP);
  if (files.length <= LARGE_STEP) return { links: [], kept: [...edges] };
  const within = edges.filter((edge) => files.includes(edge.file));
  const linked = within.filter((edge) => edge.link);
  const groups = groupBy(linked, ({ from, link }) => `${from} ${link!.name}`);
  const links = [...groups.values()].sort(([a], [b]) => rankOf(a) - rankOf(b));
  const nameOf = ([{ link }]: Edge[]): Link => ({ name: link!.name, at: link!.at });
  for (const link of [...links].reverse()) {
    const kept = within.filter((edge) => !link.includes(edge));
    if (isSplit(kept)) return { links: [nameOf(link)], kept };
  }
  let kept = within.filter((edge) => !edge.link);
  const loose = links.filter((link) => {
    if (!isSplit([...kept, ...link])) return true;
    kept = [...kept, ...link];
    return false;
  });
  return { links: loose.map(nameOf), kept };
}

export function portOrder(nodes: string[], needsOf: (node: string) => string[]): string[][] {
  const groups: string[][] = [];
  const indexes = new Map<string, number>();
  const stack: string[] = [];
  const stacked = new Set<string>();
  const known = new Set(nodes);
  const visit = (node: string): number => {
    const index = indexes.size;
    let low = index;
    indexes.set(node, index);
    stack.push(node);
    stacked.add(node);
    for (const next of needsOf(node)) {
      if (!known.has(next)) continue;
      const found = indexes.get(next);
      if (found === undefined) low = Math.min(low, visit(next));
      else if (stacked.has(next)) low = Math.min(low, found);
    }
    if (low === index) {
      const group = stack.splice(stack.lastIndexOf(node));
      for (const member of group) stacked.delete(member);
      groups.push(group);
    }
    return low;
  };
  for (const node of nodes) if (!indexes.has(node)) visit(node);
  return groups;
}

export async function readPlan(app: App) {
  const rails = await requireManifest(app);
  const cache = await openCache(app);
  const rubyFiles = await extractRuby(app, cache);
  const [calls, names] = await readCalls(app, cache, rubyFiles);
  await cache.save();
  const resolver = new Resolver(rails.entities, calls, names);
  const files = Object.keys(calls).filter(
    (file) => levelOf(file, app.levels) === "models" && !isLeftOut(file, app.levels),
  );
  const edgeFor = (from: string, model: string, { file, link }: Dependency): Edge => {
    if (link === undefined) return { from, file };
    const { macro, name, through } = link;
    const row = rubyFiles[from]?.models?.[model]?.find((r) => r.macro === macro && r.name === name);
    const called = macro === "include" ? name : `:${name}`;
    const label = `${model} ${macro} ${called}${through === undefined ? "" : `, through: :${through}`}`;
    const at = row === undefined ? from : `${from}:${row.line}`;
    return { from, file, link: { ...link, name: label, at } };
  };
  const edges = files.flatMap((file) =>
    resolver
      .modelsOf(file)
      .flatMap((model) => resolver.dependencies(model).map((d) => edgeFor(file, model, d))),
  );
  const needed = edges.filter(({ link }) => link?.through === undefined);
  const stubs = await scaffoldFiles(app, rubyFiles);
  const unported = readReadiness(app.levels, rails, calls, names).levels.models?.unported ?? [];
  const modelFor = (rubyFile: string) => {
    const test = rubyFile.replace(/^app\/(.*)\.rb$/, "spec/$1_spec.rb");
    const targets = [rubyFileToTs(rubyFile), ...rubyTestFileToTs(test)];
    return {
      rubyFile,
      stubs: targets.filter((file) => Object.hasOwn(stubs, file)),
      unported: unported.flatMap(({ name, at, sites }) => {
        const own = sites.filter((site) => site.startsWith(`${rubyFile}:`));
        return own.length > 0 ? [{ name, at, sites: own }] : [];
      }),
    };
  };
  const untied = orderBy(files, edges).map((group) => {
    const own = new Set(group);
    const { links, kept } = looseLinks(
      group,
      edges.filter(({ from }) => own.has(from)),
    );
    const order = links.length > 0 ? orderBy(group, kept) : [group];
    return { links, step: order.flatMap((part) => orderBy(part, needed).flat()).map(modelFor) };
  });
  return {
    rails: rails.version,
    steps: untied.map(({ step }) => step),
    links: untied.map(({ links }) => links),
  };
}

export async function plan(app: App, args: readonly string[]): Promise<number> {
  if (args.length > 0) throw new ParityError(`unknown argument ${args[0]}`);
  if (!(await File.isDirectoryAsync(app.rubyRoot))) {
    throw new ParityError(`the Rails app ${app.rubyRoot} is not a directory`);
  }
  await printRails(app);
  const { rails, steps, links } = await readPlan(app);
  const size = `${steps.flat().length} models in ${steps.length} steps`;
  console.log(`${app.name} port order: ${size}, against Rails ${rails}`);
  for (const [i, models] of steps.entries()) {
    const title = models.map((model) => model.rubyFile).join(", ");
    const suffix = models.length > 1 ? ": port together" : "";
    console.log(`${`${i + 1}.`.padStart(5)} ${title}${suffix}`);
    if (links[i].length > 0) console.log("        leave out first, to port it in the order below:");
    for (const { name, at } of links[i]) console.log(`          ${name} (${at})`);
    for (const { rubyFile, stubs, unported } of models) {
      const lines = stubs.map((file) => `write ${file}`);
      if (lines.length === 0) lines.push(`${rubyFile} has its files`);
      lines.push(...unported.map((u) => `unported ${u.name} (${u.at}): ${u.sites.join(", ")}`));
      for (const line of lines) console.log(`        ${line}`);
    }
  }
  return 0;
}
