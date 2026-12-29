/**
 * The bare-`unknown` count gate (RFC 0476).
 *
 * Counts, per declaration file a package ships, the exported functions and the
 * public or protected members whose type is `unknown` or `Promise<unknown>`, and
 * fails when a file is above its count at the base ref. `no-explicit-any` does
 * not see `unknown`, so an untyped result is written that way.
 *
 * It reads the emitted `.d.ts` and not the source, so an inferred `unknown`
 * counts the same as a written one. The base ref is built in a temporary
 * worktree that starts from a copy of this tree's build, so `tsc --build`
 * recompiles only what the branch changed and its dependents. Nothing is
 * committed: no list to seed, tighten or conflict on.
 *
 * A member with `@returnsUnknown PERMANENT` in its JSDoc, a value Ruby itself
 * does not know, or `@returnsUnknown CONVERGEABLE <story-id>` is not counted.
 *
 * `--list` prints the count per package, highest share first, and gates nothing.
 *
 * Hard rules: no node:* imports, no process.*, async fs only, no third-party
 * runtime deps. The entry point throws on failure, which is the exit status.
 */

import { execFile } from "child_process";
import * as fs from "fs/promises";
import { constants } from "fs";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import ts from "typescript-5";
import { pool } from "./pool.js";
import { ROOT_DIR } from "./root.js";
import { TOOLING_PACKAGES } from "./tooling-packages.js";

export const description = "gate the members typed bare `unknown` against a base ref (--list)";

const TAG = "returnsUnknown";
const RECEIPT = /^(?:PERMANENT|CONVERGEABLE [a-z0-9]+(?:-[a-z0-9]+){2,})$/;

export interface UnknownCount {
  /** Exported functions and public or protected members. */
  members: number;
  /** Those typed bare `unknown`, a receipted one left out. */
  unknown: string[];
  /** Receipts of the wrong shape, or on a member that is not `unknown`. */
  faults: string[];
}

interface Member {
  isUnknown: boolean;
  receipts: string[];
}

function isBareUnknown(type: ts.TypeNode | undefined): boolean {
  if (type === undefined) return false;
  if (ts.isParenthesizedTypeNode(type)) return isBareUnknown(type.type);
  if (type.kind === ts.SyntaxKind.UnknownKeyword) return true;
  return (
    ts.isTypeReferenceNode(type) &&
    ts.isIdentifier(type.typeName) &&
    type.typeName.text === "Promise" &&
    type.typeArguments?.[0]?.kind === ts.SyntaxKind.UnknownKeyword
  );
}

/** A value's type, or what it returns when it is a function written as a property. */
function valueIsUnknown(type: ts.TypeNode | undefined): boolean {
  return isBareUnknown(type && ts.isFunctionTypeNode(type) ? type.type : type);
}

/** The object types written in a value's type, through parentheses and intersections. */
function objectTypes(type: ts.TypeNode | undefined): ts.TypeLiteralNode[] {
  if (type === undefined) return [];
  if (ts.isParenthesizedTypeNode(type)) return objectTypes(type.type);
  if (ts.isIntersectionTypeNode(type)) return type.types.flatMap(objectTypes);
  return ts.isTypeLiteralNode(type) && type.members.length > 0 ? [type] : [];
}

function receiptsOf(node: ts.Node): string[] {
  return ts
    .getJSDocTags(node)
    .filter((tag) => tag.tagName.text === TAG)
    .map((tag) => (ts.getTextOfJSDocComment(tag.comment) ?? "").trim());
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(node) && !!ts.getModifiers(node)?.some((m) => m.kind === kind);
}

/** The {@link UnknownCount} of one declaration file. Overloads of a name count once. */
export function countUnknown(text: string, file = "index.d.ts"): UnknownCount {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true);
  const members = new Map<string, Member>();
  const add = (name: string, isUnknown: boolean, node: ts.Node): void => {
    const member = members.get(name) ?? { isUnknown: false, receipts: [] };
    member.isUnknown ||= isUnknown;
    member.receipts.push(...receiptsOf(node));
    members.set(name, member);
  };
  const exported = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier) continue;
    if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) continue;
    for (const { propertyName, name } of statement.exportClause.elements) {
      exported.add((propertyName ?? name).text);
    }
  }

  /**
   * An exported value. A ported Ruby module is an object, so its members count
   * and not the object, down through `ClassMethods` and an intersection.
   */
  const addValue = (name: string, type: ts.TypeNode | undefined, node: ts.Node): void => {
    const literals = objectTypes(type);
    if (literals.length === 0) add(name, valueIsUnknown(type), node);
    for (const { members: nodes } of literals) {
      for (const member of nodes) {
        if (!member.name) continue;
        const memberName = `${name}.${member.name.getText(source)}`;
        if (ts.isMethodSignature(member) || ts.isGetAccessorDeclaration(member)) {
          add(memberName, isBareUnknown(member.type), member);
        } else if (ts.isPropertySignature(member)) {
          addValue(memberName, member.type, member);
        }
      }
    }
  };

  const typeMembers = (
    owner: string,
    nodes: readonly (ts.ClassElement | ts.TypeElement)[],
    isClass: boolean,
  ): void => {
    for (const node of nodes) {
      if (hasModifier(node, ts.SyntaxKind.PrivateKeyword)) continue;
      if (!node.name || ts.isPrivateIdentifier(node.name)) continue;
      const isStatic = hasModifier(node, ts.SyntaxKind.StaticKeyword);
      const name = `${owner}${isStatic ? "." : "#"}${node.name.getText(source)}`;
      if (
        ts.isMethodDeclaration(node) ||
        ts.isMethodSignature(node) ||
        ts.isGetAccessorDeclaration(node)
      ) {
        add(name, isBareUnknown(node.type), node);
      } else if (ts.isPropertyDeclaration(node) || ts.isPropertySignature(node)) {
        if (isClass) addValue(name, node.type, node);
        else add(name, isBareUnknown(node.type), node);
      }
    }
  };

  const visit = (statements: readonly ts.Statement[], scope: string, all: boolean): void => {
    const isShipped = (node: ts.Node, name: string): boolean =>
      all || hasModifier(node, ts.SyntaxKind.ExportKeyword) || exported.has(name);
    for (const node of statements) {
      if (ts.isFunctionDeclaration(node)) {
        const name = node.name?.text ?? "default";
        if (isShipped(node, name)) add(`${scope}${name}`, isBareUnknown(node.type), node);
      } else if (ts.isVariableStatement(node)) {
        for (const declaration of node.declarationList.declarations) {
          const name = declaration.name.getText(source);
          if (isShipped(node, name)) {
            addValue(`${scope}${name}`, declaration.type, declaration);
          }
        }
      } else if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) {
        const name = node.name?.text ?? "default";
        if (isShipped(node, name)) {
          typeMembers(`${scope}${name}`, node.members, ts.isClassDeclaration(node));
        }
      } else if (ts.isModuleDeclaration(node) && node.body && ts.isModuleBlock(node.body)) {
        const name = node.name.text;
        if (isShipped(node, name) || ts.isStringLiteral(node.name)) {
          visit(node.body.statements, `${scope}${name}.`, true);
        }
      }
    }
  };
  visit(source.statements, "", false);

  const count: UnknownCount = { members: members.size, unknown: [], faults: [] };
  for (const [name, { isUnknown, receipts }] of members) {
    if (isUnknown && receipts.length === 0) count.unknown.push(name);
    for (const receipt of receipts) {
      if (!RECEIPT.test(receipt)) {
        count.faults.push(
          `${name}: @${TAG} takes PERMANENT or CONVERGEABLE <story-id>, not ${JSON.stringify(receipt)}`,
        );
      } else if (!isUnknown) {
        count.faults.push(`${name}: @${TAG} on a member that is not \`unknown\``);
      }
    }
  }
  return count;
}

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await promisify(execFile)("git", args, { cwd, maxBuffer: 1 << 26 });
  return stdout;
}

async function exists(file: string): Promise<boolean> {
  return fs.access(file).then(
    () => true,
    () => false,
  );
}

async function shippedPackages(root: string): Promise<string[]> {
  const names: string[] = [];
  for (const name of (await fs.readdir(path.join(root, "packages"))).sort()) {
    const manifest = path.join(root, "packages", name, "package.json");
    if (TOOLING_PACKAGES.has(name) || !(await exists(manifest))) continue;
    const { private: isPrivate } = JSON.parse(await fs.readFile(manifest, "utf8")) as {
      private?: boolean;
    };
    if (!isPrivate) names.push(name);
  }
  return names;
}

/** The text of each declaration file under the shipped packages' `dist/`, by repo-relative path. */
async function declarations(
  root: string,
  packages: readonly string[],
): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const name of packages) {
    const dist = path.join(root, "packages", name, "dist");
    const entries = (await exists(dist)) ? await fs.readdir(dist, { recursive: true }) : [];
    for (const entry of entries.sort()) {
      if (!entry.endsWith(".d.ts")) continue;
      const file = path.join(dist, entry);
      files.set(path.relative(root, file), await fs.readFile(file, "utf8"));
    }
  }
  return files;
}

const BUILD_INPUT =
  /^(?:packages\/[^/]+\/(?:lib\/.*\.[cm]?tsx?|tsconfig[^/]*\.json|package\.json)|tsconfig[^/]*\.json|package\.json|pnpm-lock\.yaml)$/;

async function changedInputs(ref: string, cwd: string): Promise<string[]> {
  const diffed = await git(["diff", "--name-only", "--no-renames", ref], cwd);
  const untracked = await git(["ls-files", "--others", "--exclude-standard"], cwd);
  return `${diffed}${untracked}`.split("\n").filter((file) => BUILD_INPUT.test(file));
}

/** The declaration file at the base ref of each one whose source was renamed since. */
async function renamedFrom(ref: string, cwd: string): Promise<Map<string, string>> {
  const status = await git(["diff", "-M", "-l0", "--name-status", "--diff-filter=R", ref], cwd);
  const emitted = (file: string): string =>
    file.replace(/^(packages\/[^/]+)\/lib\/(.*)\.ts$/, "$1/dist/$2.d.ts");
  return new Map(
    status
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => line.split("\t"))
      .map(([, from, to]) => [emitted(to), emitted(from)]),
  );
}

/**
 * Copies `packages/<name>/node_modules` as links. pnpm writes them relative, so
 * a workspace package resolves inside the new tree and not in this one.
 */
async function copyLinks(from: string, to: string): Promise<void> {
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    const [source, target] = [path.join(from, entry.name), path.join(to, entry.name)];
    if (entry.isSymbolicLink()) {
      await fs.mkdir(to, { recursive: true });
      await fs.symlink(await fs.readlink(source), target);
    } else if (entry.isDirectory() && entry.name.startsWith("@")) {
      await copyLinks(source, target);
    }
  }
}

/**
 * Dates the files of `tree` that are the same in `cwd` before the copied build,
 * so `tsc --build` finds only the others newer than it.
 */
async function ageUnchanged(tree: string, ref: string, cwd: string): Promise<void> {
  const changed = new Set(
    (await git(["diff", "--name-only", "--no-renames", "-z", ref], cwd)).split("\0"),
  );
  const tracked = (await git(["ls-files", "-z", "--", "packages", "tsconfig*.json"], tree)).split(
    "\0",
  );
  await pool(
    tracked.filter((file) => file !== "" && !changed.has(file)),
    64,
    (file) => fs.lutimes(path.join(tree, file), 0, 0),
  );
}

/**
 * The dependencies a manifest in `tree` declares that are not installed in
 * `cwd`: those of a package or an import the branch removed.
 */
export async function uninstalled(tree: string, cwd: string): Promise<string[]> {
  const dirs = (await fs.readdir(path.join(tree, "packages"))).map((name) => `packages/${name}`);
  const missing: string[] = [];
  for (const dir of ["", ...dirs.sort()]) {
    const manifest = path.join(tree, dir, "package.json");
    if (!(await exists(manifest))) continue;
    const { dependencies, devDependencies } = JSON.parse(await fs.readFile(manifest, "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    for (const name of Object.keys({ ...dependencies, ...devDependencies })) {
      if (await exists(path.join(cwd, dir, "node_modules", name))) continue;
      missing.push(`${dir || "."}: ${name}`);
    }
  }
  return missing;
}

/**
 * Builds the declarations of `ref`, checked out in `tree`, from a copy of the
 * build in `cwd`. The base is installed from its own lockfile when it needs a
 * dependency `cwd` no longer has; otherwise the links of `cwd` do.
 */
async function buildAt(
  tree: string,
  ref: string,
  packages: readonly string[],
  cwd: string,
): Promise<void> {
  await ageUnchanged(tree, ref, cwd);
  const install = (await uninstalled(tree, cwd)).length > 0;
  if (install) {
    await promisify(execFile)(
      "pnpm",
      ["install", "--frozen-lockfile", "--prefer-offline", "--ignore-scripts"],
      { cwd: tree, maxBuffer: 1 << 26 },
    ).catch(({ stdout }: { stdout: string }) => {
      throw new Error(`unknown-count gate: the base ref does not install:\n${stdout}`);
    });
  } else {
    await fs.symlink(path.join(cwd, "node_modules"), path.join(tree, "node_modules"));
  }
  const names = (await fs.readdir(path.join(tree, "packages"))).sort();
  for (const name of names) {
    const [from, to] = [path.join(cwd, "packages", name), path.join(tree, "packages", name)];
    if (!install && (await exists(path.join(from, "node_modules")))) {
      await copyLinks(path.join(from, "node_modules"), path.join(to, "node_modules"));
    }
    for (const built of ["dist", "tsconfig.tsbuildinfo"]) {
      if (!(await exists(path.join(from, built)))) continue;
      await fs.cp(path.join(from, built), path.join(to, built), {
        recursive: true,
        mode: constants.COPYFILE_FICLONE,
        preserveTimestamps: true,
      });
    }
  }
  const tsc = path.join(cwd, "node_modules/.bin/tsc");
  const projects: string[] = [];
  for (const name of packages) {
    const project = `packages/${name}/tsconfig.json`;
    if (await exists(path.join(tree, project))) projects.push(project);
  }
  await promisify(execFile)(tsc, ["--build", ...projects], {
    cwd: tree,
    maxBuffer: 1 << 26,
  }).catch(({ stdout }: { stdout: string }) => {
    throw new Error(`unknown-count gate: the base ref does not build:\n${stdout}`);
  });
}

/** The declarations of `ref`, built in a temporary worktree that is removed afterwards. */
async function declarationsAt(
  ref: string,
  packages: readonly string[],
  cwd: string,
): Promise<Map<string, string>> {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "unknown-count-"));
  const tree = path.join(parent, "base");
  await git(["worktree", "add", "--detach", tree, ref], cwd);
  try {
    await buildAt(tree, ref, packages, cwd);
    return await declarations(tree, packages);
  } finally {
    await git(["worktree", "remove", "--force", tree], cwd).catch(() => "");
    await fs.rm(parent, { recursive: true, force: true });
  }
}

/** The files of `current` above their count in `base`, with the members to look at. */
export function unknownExceedances(
  base: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>,
  renamed: ReadonlyMap<string, string> = new Map(),
): string[] {
  const rows: string[] = [];
  for (const [file, text] of current) {
    const was = base.get(file) ?? base.get(renamed.get(file) ?? "") ?? "";
    if (was === text) continue;
    const now = countUnknown(text, file).unknown;
    const then = countUnknown(was, file).unknown;
    if (now.length <= then.length) continue;
    const added = now.filter((name) => !then.includes(name));
    rows.push(`  ${file}: ${then.length} → ${now.length} (${added.join(", ")})`);
  }
  return rows;
}

function list(files: ReadonlyMap<string, string>): string {
  const packages = new Map<string, { members: number; unknown: number }>();
  for (const [file, text] of files) {
    const name = file.split(path.sep)[1];
    const row = packages.get(name) ?? { members: 0, unknown: 0 };
    const { members, unknown } = countUnknown(text, file);
    packages.set(name, {
      members: row.members + members,
      unknown: row.unknown + unknown.length,
    });
  }
  const share = ({ members, unknown }: { members: number; unknown: number }): number =>
    members === 0 ? 0 : unknown / members;
  return [...packages]
    .sort(([a, x], [b, y]) => share(y) - share(x) || (a < b ? -1 : 1))
    .map(
      ([name, row]) =>
        `${name.padEnd(32)}${String(row.unknown).padStart(6)} of ${String(row.members).padStart(6)}  ${Math.round(share(row) * 100)}%`,
    )
    .join("\n");
}

export async function main(argv: readonly string[] = [], cwd = ROOT_DIR): Promise<string> {
  const packages = await shippedPackages(cwd);
  const current = await declarations(cwd, packages);
  if (current.size === 0) throw new Error("unknown-count gate: run `pnpm build` first");
  if (argv.includes("--list")) return list(current);
  const faults = [...current]
    .filter(([, text]) => text.includes(`@${TAG}`))
    .flatMap(([file, text]) => countUnknown(text, file).faults.map((f) => `  ${file}: ${f}`));
  if (faults.length > 0) throw new Error(`unknown-count gate:\n${faults.join("\n")}`);

  const i = argv.indexOf("--base");
  if (i >= 0 && argv[i + 1] === undefined) throw new Error("usage: --base <ref>");
  const baseRef = i >= 0 ? argv[i + 1] : "origin/main";
  const ref = (
    await git(i >= 0 ? ["rev-parse", baseRef] : ["merge-base", baseRef, "HEAD"], cwd)
  ).trim();
  const inputs = await changedInputs(ref, cwd);
  if (inputs.length === 0) return `unknown-count gate: OK (nothing built differs from ${baseRef})`;
  const base = await declarationsAt(ref, packages, cwd);
  const grew = unknownExceedances(base, current, await renamedFrom(ref, cwd));
  if (grew.length > 0) {
    throw new Error(
      `unknown-count gate: ${grew.length} declaration file(s) with more members typed bare ` +
        `\`unknown\` than at ${baseRef} (${ref.slice(0, 10)}):\n${grew.join("\n")}\n` +
        `Give each the type the Ruby method returns. For a value Ruby itself does not know, ` +
        `write \`@${TAG} PERMANENT\` in its JSDoc.`,
    );
  }
  return `unknown-count gate: OK (${current.size} declaration files, against ${ref.slice(0, 10)})`;
}
