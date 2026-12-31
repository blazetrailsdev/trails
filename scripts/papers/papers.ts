import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";

import type { UpstreamSource } from "@blazetrails/parity/vendored-sources";

export interface PapersOptions {
  root: string;
  sources: readonly UpstreamSource[];
  /** Absolute vendored root of a source. */
  sourceRoot: (source: UpstreamSource) => string;
  /** Source name → `packages/<dir>` names that port it. */
  sourceDirs: ReadonlyMap<string, readonly string[]>;
  config: PapersConfig;
  /** Package name → reviewed reason; only-shrink. */
  exceptions: Readonly<Record<string, string>>;
}

export interface PapersConfig {
  allowlist: string[];
  /** Read-anchor sources no parity package names, routed to the package that ports them. */
  sourcePackages: Record<string, string[]>;
  /** Extra attribution paragraphs, by package directory. */
  notes: Record<string, string>;
  /** SPDX expression of the code a `notes` entry licenses beyond its upstreams, by package directory. */
  noteLicenses: Record<string, string>;
}

interface Upstream {
  name: string;
  url: string;
  version: string;
  license: string;
  copyrights: string[];
  files: { name: string; text: string }[];
  notice: string | null;
}

interface Workspace {
  dir: string;
  path: string;
  json: Record<string, unknown> & { name: string; version: string };
  published: boolean;
}

export interface LockNode {
  license: string;
  dependencies: string[];
  upstreams?: string[];
}

export interface Lock {
  nodes: Record<string, LockNode>;
}

export interface PapersResult {
  problems: string[];
  writes: Map<string, string>;
}

const LICENSE_FILE =
  /^(MIT-LICENSE|APACHE-LICENSE|LICEN[CS]E|COPYING|BSDL|MIT(?=\.md$))(\.(md|txt))?$/i;
const TABLE_START = "<!-- papers:third-party-ports:start -->";
const TABLE_END = "<!-- papers:third-party-ports:end -->";
export const LOCK_FILE = "papers.lock.json";

const fs = () => getFs();
const join = (...parts: string[]) => getPath().join(...parts);

async function readText(path: string): Promise<string | null> {
  return (await fs().exists(path)) ? fs().readFile(path, "utf-8") : null;
}

/** The SPDX expression of an upstream's license files, read off their text. */
export function detectLicense(text: string): string {
  if (/2-clause BSDL|same terms as Ruby/.test(text)) return "BSD-2-Clause OR Ruby";
  const found: string[] = [];
  if (/Permission is hereby granted, free of charge|opensource\.org\/licenses\/MIT\b/.test(text)) {
    found.push("MIT");
  }
  if (/Permission to use, copy, modify, and\/or distribute this software/.test(text)) {
    found.push("ISC");
  }
  if (/Apache License[\s\S]{0,80}Version 2\.0/.test(text)) found.push("Apache-2.0");
  if (/Redistribution and use in source and binary forms/.test(text)) {
    found.push(/Neither the name/.test(text) ? "BSD-3-Clause" : "BSD-2-Clause");
  }
  if (found.length === 0) throw new Error(`papers: unrecognized upstream license text`);
  return found.join(" AND ");
}

function wrap(expr: string): string {
  return / OR /.test(expr) ? `(${expr})` : expr;
}

/** trails' own MIT, then each distinct upstream license, in source order. */
export function packageLicense(upstreams: readonly Pick<Upstream, "license">[]): string {
  const parts = ["MIT"];
  for (const upstream of upstreams) {
    for (const part of upstream.license.split(" AND ").map(wrap)) {
      if (!parts.includes(part)) parts.push(part);
    }
  }
  return parts.join(" AND ");
}

/** Whether an SPDX expression is satisfiable from the allowlist alone. */
export function isAllowed(expr: string, allowlist: readonly string[]): boolean {
  const tokens = expr.match(/\(|\)|[^\s()]+/g) ?? [];
  let i = 0;
  const primary = (): boolean => {
    if (tokens[i] === "(") {
      i++;
      const value = or();
      i++;
      return value;
    }
    const id = tokens[i++] ?? "";
    if (tokens[i] === "WITH") i += 2;
    return allowlist.includes(id.replace(/\+$/, ""));
  };
  const and = (): boolean => {
    let value = primary();
    while (tokens[i] === "AND") {
      i++;
      value = primary() && value;
    }
    return value;
  };
  const or = (): boolean => {
    let value = and();
    while (tokens[i] === "OR") {
      i++;
      value = and() || value;
    }
    return value;
  };
  return tokens.length > 0 && or();
}

function npmLicense(json: Record<string, unknown>): string {
  const license = json.license as string | { type?: string } | undefined;
  if (typeof license === "string") return license;
  if (license?.type) return license.type;
  const licenses = json.licenses as { type?: string }[] | undefined;
  if (Array.isArray(licenses) && licenses.length > 0) {
    return licenses.map((l) => l.type ?? "UNKNOWN").join(" OR ");
  }
  return "UNKNOWN";
}

/** The body of a README's `License` section, for a gem that ships no license file. */
function licenseSection(readme: string): string | null {
  const section = /^(#+) Licen[sc]e[ \t]*\n([\s\S]*?)(?=^#{1,6} |$(?![\s\S]))/im.exec(readme);
  return section?.[2].trim() || null;
}

/** Each `Author::` / `Copyright::` / `License::` block of a `README.rdoc`, for a gem that ships no license file. */
function rdocLicense(readme: string): string | null {
  const blocks = readme.match(/^(?:\w+::[ \t]+.*(?:\n|$))+/gm) ?? [];
  return (
    blocks
      .filter((block) => /^License::/m.test(block))
      .map((block) => block.trim())
      .join("\n\n") || null
  );
}

async function readUpstream(source: UpstreamSource, root: string): Promise<Upstream> {
  const entries = ((await fs().readdir!(root)) ?? []).sort();
  const files: Upstream["files"] = [];
  for (const name of entries.filter((entry) => LICENSE_FILE.test(entry))) {
    files.push({ name, text: (await fs().readFile(join(root, name), "utf-8")).trimEnd() });
  }
  if (files.length === 0) {
    const text = licenseSection((await readText(join(root, "README.md"))) ?? "");
    if (text !== null) files.push({ name: "README.md", text });
  }
  if (files.length === 0) {
    const text = rdocLicense((await readText(join(root, "README.rdoc"))) ?? "");
    if (text !== null) files.push({ name: "README.rdoc", text });
  }
  if (files.length === 0) throw new Error(`papers: ${source.name} has no license file in ${root}`);
  const text = files.map((f) => f.text).join("\n");
  const copyrights = [
    ...new Set(
      files
        .filter((f) => !/Apache License/.test(f.text))
        .flatMap((f) => f.text.split("\n"))
        .map((line) => line.trim().replace(/^- /, ""))
        .filter((line) => /^(copyright\b|©)|is copyrighted free software/i.test(line))
        .filter((line) => !/^copyright (holders|notice|license|of)\b|\[yyyy\]|,$/i.test(line)),
    ),
  ];
  return {
    name: source.name,
    url: source.origin.url.replace(/\.git$/, ""),
    version: getPath()
      .basename(root)
      .replace(new RegExp(`^${source.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-`), ""),
    license: detectLicense(text),
    copyrights,
    files,
    notice: (await readText(join(root, "NOTICE")))?.trimEnd() ?? null,
  };
}

export function renderNotice(name: string, upstreams: readonly Upstream[], note?: string): string {
  const out = [name, "=".repeat(name.length), ""];
  if (upstreams.length === 0) {
    out.push("This package contains no code ported from a third-party project.", "");
  } else {
    out.push("This package is a TypeScript port of:", "");
    for (const u of upstreams)
      out.push(`  ${u.name} ${u.version} (${u.url}), licensed under ${u.license}`);
    out.push("");
    out.push("The ported files were modified: they are translated from Ruby to TypeScript.", "");
  }
  if (note) out.push(note.trimEnd(), "");
  const copyrights = upstreams.flatMap((u) => u.copyrights.map((c) => `  ${u.name} — ${c}`));
  if (copyrights.length > 0) out.push("Original copyrights:", "", ...copyrights, "");
  for (const u of upstreams) {
    if (u.notice) {
      const title = `NOTICE (${u.name})`;
      out.push(title, "-".repeat(title.length), "", u.notice, "");
    }
    for (const file of u.files) {
      const title = `${file.name} (${u.name})`;
      out.push(title, "-".repeat(title.length), "", file.text, "");
    }
  }
  return out.join("\n").trimEnd() + "\n";
}

async function readWorkspaces(root: string): Promise<Workspace[]> {
  const out: Workspace[] = [];
  for (const dir of ((await fs().readdir!(join(root, "packages"))) ?? []).sort()) {
    const path = join(root, "packages", dir);
    const text = await readText(join(path, "package.json"));
    if (text === null) continue;
    const json = JSON.parse(text) as Workspace["json"];
    out.push({ dir, path, json, published: json.private !== true });
  }
  return out;
}

async function resolveDep(from: string, dep: string): Promise<string | null> {
  let dir = from;
  for (;;) {
    const candidate = join(dir, "node_modules", dep);
    if (await fs().exists(join(candidate, "package.json"))) return fs().realpath!(candidate);
    const parent = getPath().dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

type GraphNode = LockNode & { optional: string[] };

async function walk(
  start: string,
  graph: Map<string, GraphNode>,
  byPath: Map<string, string>,
  workspaceOf: (path: string) => { upstreams?: string[] } | undefined,
): Promise<string> {
  const known = byPath.get(start);
  if (known) return known;
  const json = JSON.parse(await fs().readFile(join(start, "package.json"), "utf-8"));
  const workspace = workspaceOf(start);
  const key = workspace ? json.name : `${json.name}@${json.version}`;
  byPath.set(start, key);
  const node: GraphNode = { license: npmLicense(json), dependencies: [], optional: [] };
  if (workspace?.upstreams) node.upstreams = workspace.upstreams;
  graph.set(key, node);
  for (const field of ["dependencies", "optionalDependencies"] as const) {
    for (const dep of Object.keys(json[field] ?? {}).sort()) {
      const resolved = await resolveDep(start, dep);
      if (resolved === null) {
        if (field === "optionalDependencies") continue;
        throw new Error(`papers: ${key} depends on ${dep}, which is not installed`);
      }
      const edges = field === "dependencies" ? node.dependencies : node.optional;
      const depKey = await walk(resolved, graph, byPath, workspaceOf);
      if (!edges.includes(depKey)) edges.push(depKey);
    }
  }
  return key;
}

export function closure(
  nodes: Readonly<Record<string, LockNode>> | ReadonlyMap<string, GraphNode>,
  from: string,
): Set<string> {
  const get = (k: string) =>
    nodes instanceof Map ? nodes.get(k) : (nodes as Record<string, GraphNode>)[k];
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length > 0) {
    const key = stack.pop()!;
    const node = get(key);
    if (seen.has(key) || !node) continue;
    seen.add(key);
    stack.push(...node.dependencies);
  }
  return seen;
}

/** Every node whose recorded license, upstreams or edges differ between two locks. */
export function changedNodes(before: Lock, after: Lock): Set<string> {
  const changed = new Set<string>();
  for (const key of new Set([...Object.keys(before.nodes), ...Object.keys(after.nodes)])) {
    if (JSON.stringify(before.nodes[key]) !== JSON.stringify(after.nodes[key])) changed.add(key);
  }
  return changed;
}

function renderTable(rows: string[][]): string {
  const header = ["Package", "Upstream", "Version", "License"];
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]) => `| ${cells.map((c, i) => c.padEnd(widths[i])).join(" | ")} |`;
  return [line(header), line(widths.map((w) => "-".repeat(w))), ...rows.map(line)].join("\n");
}

export async function papers(options: PapersOptions): Promise<PapersResult> {
  const { root, config } = options;
  const problems: string[] = [];
  const writes = new Map<string, string>();
  const workspaces = await readWorkspaces(root);
  const published = workspaces.filter((w) => w.published);

  const dirSources = new Map<string, UpstreamSource[]>();
  for (const source of options.sources) {
    const dirs = [
      ...(options.sourceDirs.get(source.name) ?? []),
      ...(config.sourcePackages[source.name] ?? []),
    ];
    for (const dir of new Set(dirs)) {
      const list = dirSources.get(dir) ?? [];
      list.push(source);
      dirSources.set(dir, list);
    }
  }

  const upstreamCache = new Map<string, Upstream>();
  const upstreamsByDir = new Map<string, Upstream[]>();
  const tableRows: string[][] = [];
  for (const ws of published) {
    const upstreams: Upstream[] = [];
    for (const source of dirSources.get(ws.dir) ?? []) {
      let upstream = upstreamCache.get(source.name);
      if (!upstream) {
        upstream = await readUpstream(source, options.sourceRoot(source));
        upstreamCache.set(source.name, upstream);
      }
      upstreams.push(upstream);
      tableRows.push([
        ws.json.name,
        `[${upstream.name}](${upstream.url})`,
        upstream.version,
        upstream.license,
      ]);
    }
    upstreamsByDir.set(ws.dir, upstreams);

    const notice = renderNotice(ws.json.name, upstreams, config.notes[ws.dir]);
    const noticePath = join(ws.path, "NOTICE");
    if ((await readText(noticePath)) !== notice) {
      problems.push(`${ws.json.name}: NOTICE is out of date`);
      writes.set(noticePath, notice);
    }
    const noteLicense = config.noteLicenses[ws.dir];
    const license = packageLicense(
      noteLicense ? [...upstreams, { license: noteLicense }] : upstreams,
    );
    const files = (ws.json.files as string[] | undefined) ?? [];
    if (ws.json.license !== license || !files.includes("NOTICE")) {
      if (ws.json.license !== license) {
        problems.push(
          `${ws.json.name}: package.json license is ${JSON.stringify(ws.json.license)}, expected ${JSON.stringify(license)}`,
        );
      }
      if (!files.includes("NOTICE"))
        problems.push(`${ws.json.name}: package.json files does not list NOTICE`);
      const json: Workspace["json"] = { ...ws.json, license };
      if (!files.includes("NOTICE")) {
        const at = files.findIndex((f) => f.startsWith("!"));
        json.files =
          at === -1 ? [...files, "NOTICE"] : [...files.slice(0, at), "NOTICE", ...files.slice(at)];
      }
      ws.json = json;
      writes.set(join(ws.path, "package.json"), JSON.stringify(json, null, 2) + "\n");
    }
  }

  const graph = new Map<string, GraphNode>();
  const byPath = new Map<string, string>();
  const wsByPath = new Map(workspaces.map((w) => [w.path, w]));
  const roots = new Map<string, string>();
  for (const ws of published) {
    roots.set(
      ws.json.name,
      await walk(await fs().realpath!(ws.path), graph, byPath, (path) => {
        const w = wsByPath.get(path);
        if (!w) return undefined;
        return w.published
          ? { upstreams: (upstreamsByDir.get(w.dir) ?? []).map((u) => `${u.name}@${u.version}`) }
          : {};
      }),
    );
  }
  for (const ws of published) {
    const key = roots.get(ws.json.name)!;
    graph.get(key)!.license = ws.json.license as string;
  }

  const required = new Set([...roots.values()].flatMap((key) => [...closure(graph, key)]));
  const after: Lock = { nodes: {} };
  for (const key of [...required].sort()) {
    const { optional: _optional, ...node } = graph.get(key)!;
    after.nodes[key] = node;
  }
  const lockPath = join(root, LOCK_FILE);
  const lockText = JSON.stringify(after, null, 2) + "\n";
  const beforeText = await readText(lockPath);
  if (beforeText !== lockText) {
    const before: Lock = beforeText ? JSON.parse(beforeText) : { nodes: {} };
    const changed = changedNodes(before, after);
    for (const [name, key] of roots) {
      const hit = [...closure(after.nodes, key), ...closure(before.nodes, key)].filter((k) =>
        changed.has(k),
      );
      if (hit.length > 0) {
        problems.push(
          `${name}: ${LOCK_FILE} is out of date for ${[...new Set(hit)].sort().join(", ")}`,
        );
      }
    }
    if (!problems.some((p) => p.includes(LOCK_FILE))) problems.push(`${LOCK_FILE} is out of date`);
    writes.set(lockPath, lockText);
  }

  const used = new Set<string>();
  for (const [key, node] of Object.entries(after.nodes)) {
    if (isAllowed(node.license, config.allowlist)) continue;
    if (Object.hasOwn(options.exceptions, key)) {
      used.add(key);
      continue;
    }
    const dependents = [...roots]
      .filter(([, rootKey]) => closure(after.nodes, rootKey).has(key))
      .map(([n]) => n);
    problems.push(
      `${key}: license ${JSON.stringify(node.license)} is not on the allowlist (in the closure of ${dependents.join(", ") || "no published package"})`,
    );
  }
  for (const name of Object.keys(options.exceptions)) {
    if (!used.has(name))
      problems.push(`license exception ${name} matches no disallowed dependency: delete the row`);
  }

  const licensesPath = join(root, "LICENSES.md");
  const licensesMd = (await readText(licensesPath)) ?? "";
  const section = `${TABLE_START}\n\n${renderTable(tableRows)}\n\n${TABLE_END}`;
  const start = licensesMd.indexOf(TABLE_START);
  const next =
    start === -1
      ? `${licensesMd.trimEnd()}\n\n## Third-party ports\n\nGenerated by \`pnpm papers --write\`.\n\n${section}\n`
      : licensesMd.slice(0, start) +
        section +
        licensesMd.slice(licensesMd.indexOf(TABLE_END) + TABLE_END.length);
  if (next !== licensesMd) {
    problems.push("LICENSES.md: the Third-party ports table is out of date");
    writes.set(licensesPath, next);
  }
  return { problems, writes };
}
