/**
 * Which declarations an extraction depends on.
 *
 * A program LOADS every file its imports reach, but the checker is lazy: it
 * reads another module only when it resolves a specifier to it, and
 * `resolveExternalModule` does that through `program.getSourceFile`. A `.d.ts`
 * the checker never asked for can still change an extraction in two ways, both
 * at load time: it adds to the global scope or augments another module, or its
 * own references bring other files into the program. {@link ambientKey} is a
 * hash of exactly those, so a cache entry can keep a content hash for the
 * consulted files and this weaker key for the rest. Where a reference changed,
 * {@link programAmbience} of the program as it loads now decides.
 */
import * as fs from "fs/promises";
import * as path from "path";
import * as ts from "typescript-5";
import { fileHash, hashParts, type ReadSet } from "@blazetrails/parity/shared-cache";

/** Repo-relative path → `[content hash, ambient key]` of a file loaded but not consulted. */
export type LoadedSet = Record<string, [hash: string, ambient: string]>;

/** The internal `Program` member `resolveExternalModule` calls right before `getSourceFile`. */
interface ResolvingProgram extends ts.Program {
  getResolvedModule(file: ts.SourceFile, reference: string, mode: ts.ResolutionMode): unknown;
}

/** Whether `file` holds `declare module "<reference>"`. */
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

/** Whether a file is a script, augments the global scope or a module, or exports a UMD global. */
function isAmbient(sourceFile: ts.SourceFile): boolean {
  return (
    !ts.isExternalModule(sourceFile) ||
    sourceFile.statements.some(
      (node) =>
        ts.isNamespaceExportDeclaration(node) ||
        (ts.isModuleDeclaration(node) &&
          (ts.isStringLiteral(node.name) || (node.flags & ts.NodeFlags.GlobalAugmentation) !== 0)),
    )
  );
}

/**
 * The ambient files of `program`, in the order it merges them, with the text
 * of each. The lockfile covers the text of a third-party one.
 */
export function programAmbience(program: ts.Program, rootDir: string): string {
  return hashParts(
    program
      .getSourceFiles()
      .filter(isAmbient)
      .flatMap((sourceFile) => {
        const rel = path.relative(rootDir, sourceFile.fileName).replace(/\\/g, "/");
        return [rel, rel.split("/").includes("node_modules") ? "" : sourceFile.text];
      }),
  );
}

/** Options no module resolution reads, which differ between packages. */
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
 * references and imports in order, and its whole text when it is a script,
 * augments the global scope or a module, or exports a UMD global.
 */
export function ambientKey(fileName: string, text: string): string {
  const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.ESNext);
  if (isAmbient(sourceFile)) return hashParts(["ambient", text]);
  const reached = ts.preProcessFile(text, true, false);
  const names = (refs: readonly ts.FileReference[]) =>
    JSON.stringify(refs.map((ref) => [ref.fileName, ref.resolutionMode ?? null]));
  return hashParts([
    names(reached.referencedFiles),
    names(reached.typeReferenceDirectives),
    names(reached.libReferenceDirectives),
    names(reached.importedFiles),
  ]);
}

/** Per-run memos, keyed by absolute path: packages load many of the same files. */
export interface DeclarationHashes {
  content: Map<string, Promise<string | null>>;
  ambient: Map<string, Promise<string | null>>;
}

export function declarationHashes(): DeclarationHashes {
  return { content: new Map(), ambient: new Map() };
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

async function fileAmbientKey(file: string): Promise<string | null> {
  try {
    return ambientKey(file, await fs.readFile(file, "utf-8"));
  } catch {
    return null;
  }
}

export async function hashLoadedSet(
  relPaths: readonly string[],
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
      ]);
    }),
  );
  relPaths.forEach((rel, i) => {
    const [hash, ambient] = keys[i];
    if (hash !== null && ambient !== null) loaded[rel] = [hash, ambient];
  });
  return loaded;
}

/** The content hashes of a {@link LoadedSet}, for callers that take a read-set. */
export function loadedReadSet(loaded: LoadedSet): ReadSet {
  return Object.fromEntries(Object.entries(loaded).map(([rel, [hash]]) => [rel, hash]));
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
    Object.entries(recorded).map(async ([rel, [hash, ambient]]) => {
      const file = path.join(rootDir, rel);
      if ((await memoised(hashes.content, file, fileHash)) === hash) return true;
      return (await memoised(hashes.ambient, file, fileAmbientKey)) === ambient;
    }),
  );
  return matches.every(Boolean);
}
