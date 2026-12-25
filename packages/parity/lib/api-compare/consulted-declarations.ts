/**
 * Which declarations an extraction depends on.
 *
 * A program LOADS every file its imports reach, but the checker is lazy: it
 * reads another module only when it resolves a specifier to it, and
 * `resolveExternalModule` does that through `program.getSourceFile`. A `.d.ts`
 * the checker never asked for can still change an extraction in three ways, all
 * at load time: it adds to the global scope or augments another module; its own
 * references bring other files into the program; or a module augmentation names
 * it, and what it exports decides which symbol the block merges into.
 * {@link ambientKey} is a hash of the first two and `mergeKey` of the
 * third, so a cache entry can keep a content hash for the consulted files and
 * these weaker keys for the rest. Where one changed, {@link programAmbience} of
 * the program as it loads now decides.
 */
import * as fs from "fs/promises";
import * as path from "path";
import * as ts from "typescript-5";
import { fileHash, hashParts } from "@blazetrails/parity/shared-cache";

/**
 * Repo-relative path → keys of a file loaded but not consulted. Only a file in
 * {@link augmentationTargets} has a `merge` key: what any other one exports
 * reaches no block, so it cannot change the program.
 */
export type LoadedSet = Record<string, [hash: string, ambient: string, merge?: string]>;

interface ResolvingProgram extends ts.Program {
  forEachResolvedModule(
    callback: (
      resolution: { resolvedModule?: ts.ResolvedModuleFull },
      reference: string,
      mode: ts.ResolutionMode,
    ) => void,
    file: ts.SourceFile,
  ): void;
  getResolvedModule(
    file: ts.SourceFile,
    reference: string,
    mode: ts.ResolutionMode,
  ): { resolvedModule?: ts.ResolvedModuleFull } | undefined;
}

function augments(file: ts.SourceFile, reference: string): boolean {
  return file.statements.some(
    (node) =>
      ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name) && node.name.text === reference,
  );
}

/**
 * Creates `program`'s checker, and returns a function giving the name of every
 * file it has resolved a module specifier to so far.
 *
 * Creating the checker resolves the module each `declare module "./x.js"`
 * names, to merge the block into it. The merge is only seen through that
 * module, so for a block in a declaration file it does not count until the
 * module is resolved again. Files the same merge reached (the module's
 * `export *` and alias targets) are not asked for again, so they form a group,
 * consulted as soon as one member is.
 *
 * A `declare module` or `declare global` block can name a declaration of its own
 * file, which the checker reads without asking for the file. Name resolution
 * gets there through the file's `locals`, so reading those consults it. Binding
 * and merging also read them, and neither counts: a type that names a local
 * resolves it again when it is read.
 */
export function recordConsulted(program: ts.Program): () => Set<string> {
  const resolving = program as ResolvingProgram;
  const consulted = new Set<string>();
  const groups: Set<string>[] = [];
  let creating = true;
  let request: { importer: ts.SourceFile; reference: string } | undefined;

  const getResolvedModule = resolving.getResolvedModule;
  resolving.getResolvedModule = (importer, reference, mode) => {
    request = { importer, reference };
    return getResolvedModule(importer, reference, mode);
  };
  const getSourceFile = program.getSourceFile;
  program.getSourceFile = (fileName) => {
    const sourceFile = getSourceFile(fileName);
    const from = request;
    request = undefined;
    if (sourceFile === undefined) return sourceFile;
    const group = groups.at(-1);
    if (creating && from !== undefined && group?.has(from.importer.fileName)) {
      group.add(sourceFile.fileName);
    } else if (
      creating &&
      from !== undefined &&
      isDeclarationFile(from.importer.fileName) &&
      augments(from.importer, from.reference)
    ) {
      groups.push(new Set([sourceFile.fileName]));
    } else {
      consulted.add(sourceFile.fileName);
    }
    return sourceFile;
  };
  for (const sourceFile of program.getSourceFiles()) {
    if (isDeclarationFile(sourceFile.fileName) && augmentations(sourceFile).length > 0)
      onLocalsRead(sourceFile, () => {
        if (!creating) consulted.add(sourceFile.fileName);
      });
  }
  program.getTypeChecker();
  creating = false;

  return () => {
    const all = new Set(consulted);
    let pending = groups;
    for (;;) {
      const reached = pending.filter((group) => [...group].some((file) => all.has(file)));
      if (reached.length === 0) return all;
      for (const file of reached.flatMap((group) => [...group])) all.add(file);
      pending = pending.filter((group) => !reached.includes(group));
    }
  };
}

/** Whether `fileName` can be keyed by {@link ambientKey} when it is not consulted. */
export function isDeclarationFile(fileName: string): boolean {
  return /\.d\.[cm]?ts$/.test(fileName);
}

function onLocalsRead(sourceFile: ts.SourceFile, read: () => void): void {
  const scope = sourceFile as { locals?: unknown };
  let locals = scope.locals;
  Object.defineProperty(scope, "locals", {
    configurable: true,
    enumerable: true,
    get() {
      read();
      return locals;
    },
    set(value) {
      locals = value;
    },
  });
}

function isGlobal(sourceFile: ts.SourceFile): boolean {
  return (
    !ts.isExternalModule(sourceFile) || sourceFile.statements.some(ts.isNamespaceExportDeclaration)
  );
}

function augmentations(sourceFile: ts.SourceFile): ts.ModuleDeclaration[] {
  if (!ts.isExternalModule(sourceFile)) return [];
  return sourceFile.statements.filter(
    (node): node is ts.ModuleDeclaration =>
      ts.isModuleDeclaration(node) &&
      (ts.isStringLiteral(node.name) || (node.flags & ts.NodeFlags.GlobalAugmentation) !== 0),
  );
}

function mergeSurface(sourceFile: ts.SourceFile): { key: string; follows: ts.StringLiteral[] } {
  const follows: ts.StringLiteral[] = [];
  const names = new Set<string>();
  const key: string[] = [];
  const text = (node: ts.Node) => sourceFile.text.slice(node.pos, node.end);
  const collect = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) names.add(node.text);
    ts.forEachChild(node, collect);
  };
  for (const node of sourceFile.statements) {
    if (ts.isImportDeclaration(node)) continue;
    const modifiers = ts.canHaveModifiers(node) ? (ts.getModifiers(node) ?? []) : [];
    const kinds = [node.kind, ...modifiers.map((modifier) => modifier.kind)].join(",");
    if (
      ts.isClassDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isFunctionDeclaration(node) ||
      ts.isEnumDeclaration(node)
    ) {
      key.push(`${kinds} ${node.name?.text ?? ""}`);
    } else if (ts.isVariableStatement(node)) {
      key.push(`${kinds} ${node.declarationList.declarations.map((d) => text(d.name)).join(",")}`);
    } else {
      key.push(text(node));
      if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined)
        follows.push(node.moduleSpecifier as ts.StringLiteral);
      else collect(node);
    }
  }
  for (const node of sourceFile.statements) {
    if (!ts.isImportDeclaration(node) || node.importClause === undefined) continue;
    const { name, namedBindings } = node.importClause;
    const bound = [
      ...(name === undefined ? [] : [name]),
      ...(namedBindings === undefined
        ? []
        : ts.isNamespaceImport(namedBindings)
          ? [namedBindings.name]
          : namedBindings.elements.map((element) => element.name)),
    ];
    if (!bound.some((binding) => names.has(binding.text))) continue;
    key.push(text(node));
    follows.push(node.moduleSpecifier as ts.StringLiteral);
  }
  return { key: hashParts(key), follows };
}

/** The files a module augmentation of `program` names, and those their exports come from. */
export function augmentationTargets(program: ts.Program): ts.SourceFile[] {
  const options = program.getCompilerOptions();
  const reached = new Set<ts.SourceFile>();
  const follow = (from: ts.SourceFile, reference: ts.StringLiteral): void => {
    const resolution = (program as ResolvingProgram).getResolvedModule(
      from,
      reference.text,
      ts.getModeForUsageLocation(from, reference, options),
    );
    const fileName = resolution?.resolvedModule?.resolvedFileName;
    const target = fileName === undefined ? undefined : program.getSourceFile(fileName);
    if (target === undefined || reached.has(target)) return;
    reached.add(target);
    for (const next of mergeSurface(target).follows) follow(target, next);
  };
  for (const sourceFile of program.getSourceFiles()) {
    if (!ts.isExternalModule(sourceFile)) continue;
    for (const node of sourceFile.statements) {
      if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name))
        follow(sourceFile, node.name);
    }
  }
  return [...reached];
}

function resolutionKey(
  program: ts.Program,
  rootDir: string,
  file: ts.SourceFile,
  references?: ReadonlySet<string>,
): string {
  const resolved: string[] = [];
  (program as ResolvingProgram).forEachResolvedModule((resolution, reference, mode) => {
    if (references !== undefined && !references.has(reference)) return;
    const target = resolution.resolvedModule?.resolvedFileName;
    const rel = target === undefined ? "" : path.relative(rootDir, target).replace(/\\/g, "/");
    resolved.push(JSON.stringify([reference, mode ?? null, rel]));
  }, file);
  return hashParts(resolved.sort());
}

/**
 * Repo-relative path → hash of the file every import of it resolves to, for
 * each file `program` loaded outside `node_modules`. A declaration file that
 * appears or goes changes an extraction only through the resolution of a file
 * the checker reads.
 */
export function programResolutions(program: ts.Program, rootDir: string): Record<string, string> {
  const files = program
    .getSourceFiles()
    .map((file) => [path.relative(rootDir, file.fileName).replace(/\\/g, "/"), file] as const)
    .filter(([rel]) => !rel.split("/").includes("node_modules"))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(
    files.map(([rel, file]) => [rel, resolutionKey(program, rootDir, file)]),
  );
}

function ambientSurface(program: ts.Program, rootDir: string, file: ts.SourceFile): string {
  if (isGlobal(file))
    return hashParts(["global", file.text, resolutionKey(program, rootDir, file)]);
  const blocks = augmentations(file);
  const references = new Set<string>();
  const collect = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node)) references.add(node.text);
    ts.forEachChild(node, collect);
  };
  blocks.forEach(collect);
  return hashParts([
    "blocks",
    ...blocks.map((block) => file.text.slice(block.pos, block.end)),
    resolutionKey(program, rootDir, file, references),
  ]);
}

/**
 * What `program` merges when its checker is created: its ambient files in
 * order, with the text of each and what its imports resolve to, or only those
 * of its blocks where it is a module, and what every module an augmentation
 * names exports, along with the modules those exports come from. The lockfile
 * covers a third-party file.
 */
export function programAmbience(program: ts.Program, rootDir: string): string {
  const entries = (files: readonly ts.SourceFile[], of: (file: ts.SourceFile) => string) =>
    files.flatMap((file) => {
      const rel = path.relative(rootDir, file.fileName).replace(/\\/g, "/");
      return [rel, rel.split("/").includes("node_modules") ? "" : of(file)];
    });
  return hashParts([
    ...entries(
      program.getSourceFiles().filter((file) => isGlobal(file) || augmentations(file).length > 0),
      (file) => ambientSurface(program, rootDir, file),
    ),
    "augmented",
    ...entries(augmentationTargets(program), (file) => mergeSurface(file).key),
  ]);
}

const NOT_RESOLUTION = new Set(["configFilePath", "lib", "outDir", "rootDir", "types"]);

/** What programs that are loaded and never checked share: parsed declarations and resolutions. */
export interface LoadingCache {
  parsed: Map<string, ts.SourceFile | undefined>;
  resolutions: Map<string, ts.ModuleResolutionCache>;
}

export function loadingCache(): LoadingCache {
  return { parsed: new Map(), resolutions: new Map() };
}

export function loadingHost(
  options: ts.CompilerOptions,
  { parsed, resolutions }: LoadingCache,
): ts.CompilerHost {
  const base = ts.createCompilerHost(options);
  const optionsKey = JSON.stringify(
    Object.entries(options)
      .filter(([name]) => !NOT_RESOLUTION.has(name))
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  const resolution =
    resolutions.get(optionsKey) ??
    ts.createModuleResolutionCache(base.getCurrentDirectory(), base.getCanonicalFileName, options);
  resolutions.set(optionsKey, resolution);
  const host: ts.CompilerHost = {
    ...base,
    getSourceFile: (fileName, version, ...rest) => {
      if (!isDeclarationFile(fileName)) return base.getSourceFile(fileName, version, ...rest);
      const key = JSON.stringify([fileName, version]);
      if (!parsed.has(key)) parsed.set(key, base.getSourceFile(fileName, version, ...rest));
      return parsed.get(key);
    },
    getModuleResolutionCache: () => resolution,
    resolveModuleNameLiterals: (literals, containingFile, redirected, opts, sourceFile) =>
      literals.map((literal) =>
        ts.resolveModuleName(
          literal.text,
          containingFile,
          opts,
          host,
          resolution,
          redirected,
          ts.getModeForUsageLocation(sourceFile, literal, opts),
        ),
      ),
  };
  return host;
}

/**
 * What a declaration file contributes to a program by being loaded: its
 * references and imports in order, the blocks that augment the global scope or a
 * module, and its whole text when it is a script or exports a UMD global.
 */
export function ambientKey(fileName: string, text: string): string {
  const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.ESNext);
  if (isGlobal(sourceFile)) return hashParts(["global", text]);
  const reached = ts.preProcessFile(text, true, false);
  const names = (refs: readonly ts.FileReference[]) =>
    JSON.stringify(refs.map((ref) => [ref.fileName, ref.resolutionMode ?? null]));
  return hashParts([
    names(reached.referencedFiles),
    names(reached.typeReferenceDirectives),
    names(reached.libReferenceDirectives),
    names(reached.importedFiles),
    JSON.stringify(
      sourceFile.statements
        .filter((node) => ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        .filter((node) => node.moduleSpecifier !== undefined)
        .map((node) => text.slice(node.moduleSpecifier!.pos, node.end)),
    ),
    ...augmentations(sourceFile).map((block) => text.slice(block.pos, block.end)),
  ]);
}

function mergeKey(fileName: string, text: string): string {
  return mergeSurface(ts.createSourceFile(fileName, text, ts.ScriptTarget.ESNext)).key;
}

/** Per-run memos, keyed by absolute path: packages load many of the same files. */
export interface DeclarationHashes {
  content: Map<string, Promise<string | null>>;
  ambient: Map<string, Promise<string | null>>;
  merge: Map<string, Promise<string | null>>;
}

export function declarationHashes(): DeclarationHashes {
  return { content: new Map(), ambient: new Map(), merge: new Map() };
}

function memoised(
  cache: Map<string, Promise<string | null>>,
  file: string,
  compute: (file: string) => Promise<string | null>,
): Promise<string | null> {
  let pending = cache.get(file);
  if (pending === undefined) {
    pending = compute(file);
    cache.set(file, pending);
  }
  return pending;
}

function fileKey(key: (fileName: string, text: string) => string) {
  return async (file: string): Promise<string | null> => {
    try {
      return key(file, await fs.readFile(file, "utf-8"));
    } catch {
      return null;
    }
  };
}

const fileAmbientKey = fileKey(ambientKey);
const fileMergeKey = fileKey(mergeKey);

export async function hashLoadedSet(
  relPaths: readonly string[],
  augmented: ReadonlySet<string>,
  rootDir: string,
  hashes: DeclarationHashes,
): Promise<LoadedSet> {
  const loaded: LoadedSet = {};
  const keys = await Promise.all(
    relPaths.map(async (rel) => {
      const file = path.join(rootDir, rel);
      return Promise.all([
        memoised(hashes.content, file, fileHash),
        memoised(hashes.ambient, file, fileAmbientKey),
        augmented.has(rel) ? memoised(hashes.merge, file, fileMergeKey) : undefined,
      ]);
    }),
  );
  relPaths.forEach((rel, i) => {
    const [hash, ambient, merge] = keys[i];
    if (hash === null || ambient === null || merge === null) return;
    loaded[rel] = merge === undefined ? [hash, ambient] : [hash, ambient, merge];
  });
  return loaded;
}

/**
 * Whether every loaded file still contributes what it did. Only a file whose
 * content changed is parsed.
 */
export async function loadedSetMatches(
  recorded: LoadedSet,
  rootDir: string,
  hashes: DeclarationHashes,
): Promise<boolean> {
  const matches = await Promise.all(
    Object.entries(recorded).map(async ([rel, [hash, ambient, merge]]) => {
      const file = path.join(rootDir, rel);
      if ((await memoised(hashes.content, file, fileHash)) === hash) return true;
      if ((await memoised(hashes.ambient, file, fileAmbientKey)) !== ambient) return false;
      return merge === undefined || (await memoised(hashes.merge, file, fileMergeKey)) === merge;
    }),
  );
  return matches.every(Boolean);
}
