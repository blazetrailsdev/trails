/**
 * Builds a {@link FactIndex} from the manifests the existing extractors write
 * (`ts-api.json`, `rails-api.json`, and optionally test-compare's `ts-tests.json` and `rails-tests.json`), so
 * a gate can be ported onto the index before the new extraction exists.
 *
 * `indexFromManifests` is pure; `readIndex` is the only I/O, and reads each
 * file once. No `process`.
 */
import { readFile } from "fs/promises";
import * as path from "path";

import type { TestManifest } from "@blazetrails/app-parity/test-compare/types";
import type { ApiManifest, ClassInfo, MethodInfo } from "../../types.js";
import { FactIndex, type FilePair } from "./fact-index.js";
import { type Fact, type FileRef, type Side, type TagName, classId, memberId } from "./facts.js";

/** `rubyFileToTs` in `lib/conventions.ts`, under whichever config the manifests were written from. */
export type RubyFileToTs = (rubyFile: string, pkg: string) => string;

export interface Manifests {
  ts: ApiManifest;
  ruby: ApiManifest;
  /** test-compare's `ts-tests.json` and `rails-tests.json`; without them the index has no `test` rows. */
  tsTests?: TestManifest;
  rubyTests?: TestManifest;
}

const RECEIPT = /\b(PERMANENT|CONVERGEABLE)\b(?:\s+([a-z0-9][\w-]*))?/;

/**
 * `ts-tests.json` records a TS test file from the repo root
 * (`test-compare/extract-ts-tests.ts`) and `rails-tests.json` from the gem's
 * test root. `tsTestRoot` answers a package's TS test root, the parity
 * config's `testRoot`; a TS test file under it is made relative to it, and one
 * outside it (a `testGlobs` match in another directory, or a package with no
 * `testRoot`) stays repo-relative.
 */
function packageRelative(file: string, root: string | undefined): string {
  return root !== undefined && file.startsWith(root) ? file.slice(root.length) : file;
}

/** Derives facts side by side into one list, with ids unique across every call. */
function collector(tsTestRoot: (pkg: string) => string | undefined) {
  const facts: Fact[] = [];
  const ids = new Set<string>();
  const unique = (id: string, line: number | null): string => {
    const out = ids.has(id) ? `${id}@${line}` : id;
    ids.add(out);
    return out;
  };

  const tag = (
    at: FileRef & { line: number | null },
    name: TagName,
    subject: string | null,
    value: string | null,
    reason: string | null = null,
  ) => {
    facts.push({ kind: "tag", ...at, tag: name, subject, value });
    const receipt = reason === null ? null : RECEIPT.exec(reason);
    if (!receipt) return;
    const token = receipt[1] as "PERMANENT" | "CONVERGEABLE";
    const story = token === "CONVERGEABLE" ? (receipt[2] ?? null) : null;
    facts.push({ kind: "receipt", ...at, tag: name, subject, token, story });
  };

  const member = (file: FileRef, owner: ClassFactRef | null, m: MethodInfo, isStatic: boolean) => {
    const line = m.line ?? null;
    const hostFile = m.file ?? file.file;
    const at = { ...file, file: m.declaredIn ?? hostFile, line };
    const id = unique(
      memberId({ ...file, file: hostFile }, owner?.name ?? null, m.name, isStatic),
      line,
    );
    facts.push({
      kind: "member",
      ...at,
      id,
      owner: owner?.id ?? null,
      hostFile,
      name: m.name,
      memberKind: "method",
      static: isStatic,
      visibility: m.visibility,
      params: m.params,
      admitsBoolean: m.admitsBoolean ?? null,
      endLine: m.endLine ?? null,
    });
    for (const name of m.calls ?? []) facts.push({ kind: "call", ...at, member: id, name });
    for (const site of m.callArgs ?? []) {
      const { name, args, flags } = site;
      facts.push({
        kind: "callArgs",
        ...at,
        member: id,
        name,
        args,
        flags,
        recv: site.recv ?? null,
      });
    }
    (m.skeleton ?? []).forEach((token, position) => {
      facts.push({ kind: "arm", ...at, member: id, position, token });
    });
    if (file.side === "ts" && m.internal && m.visibility === "public")
      tag(at, "internal", id, null);
    if (m.perf) tag(at, "perf", id, null);
    if (m.noRailsEquivalent !== undefined)
      tag(at, "noRailsEquivalent", id, m.noRailsEquivalent, m.noRailsEquivalent);
    for (const call of m.missingRailsCalls ?? []) {
      tag(at, "missingRailsCall", id, call, m.missingRailsCallReasons?.[call] ?? null);
    }
    for (const call of m.missingRailsArgs ?? []) {
      tag(at, "missingRailsArgs", id, call, m.missingRailsArgsReasons?.[call] ?? null);
    }
    for (const name of m.missingRailsNames ?? []) tag(at, "missingRailsName", id, name);
    for (const arm of m.inventedArms ?? []) tag(at, "inventedArm", id, arm);
    for (const from of m.inlinedFrom ?? [])
      tag(at, "inlinedFrom", id, `${from.module}#${from.hook}`);
  };

  const api = (side: Side, manifest: ApiManifest) => {
    for (const [pkg, info] of Object.entries(manifest.packages)) {
      const declarations = [
        ...Object.values(info.classes).map((c) => ["class", c] as const),
        ...Object.values(info.modules).map((c) => ["module", c] as const),
      ];
      for (const [declaration, c] of declarations) {
        const file: FileRef = { side, package: pkg, file: c.file ?? "" };
        const rubyPath = (c as ClassInfo & { fqn?: string }).fqn ?? null;
        const owner = {
          id: unique(classId(file, rubyPath ?? c.name), null),
          name: rubyPath ?? c.name,
        };
        facts.push({
          kind: "class",
          ...file,
          line: null,
          id: owner.id,
          name: c.name,
          declaration,
          rubyPath,
          reExportedFrom: c.reExportedFrom ?? null,
          superclass: c.superclass ?? null,
          superclassFile: c.superclassFile ?? null,
          includes: c.includes,
          prepends: c.prepends ?? [],
          extends: c.extends,
          ivars: c.ivars ?? [],
          classIvars: c.classIvars ?? [],
        });
        if (c.noRailsEquivalent !== undefined) {
          const reason = c.noRailsEquivalent;
          tag({ ...file, line: null }, "noRailsEquivalent", owner.id, reason, reason);
        }
        for (const m of c.instanceMethods) member(file, owner, m, m.isStatic === true);
        for (const m of c.classMethods) member(file, owner, m, true);
      }
      for (const [name, methods] of Object.entries(info.fileFunctions ?? {})) {
        for (const m of methods) member({ side, package: pkg, file: name }, null, m, false);
      }
      for (const [name, constants] of Object.entries(info.fileConstants ?? {})) {
        const at = { side, package: pkg, file: name, line: null };
        for (const constant of Object.keys(constants)) {
          const id = unique(memberId(at, null, constant, false), null);
          facts.push({
            kind: "member",
            ...at,
            id,
            owner: null,
            hostFile: name,
            name: constant,
            memberKind: "constant",
            static: false,
            visibility: "public",
            params: [],
            admitsBoolean: null,
            endLine: null,
          });
          if (side === "ts" && info.fileInternalConstants?.[name]?.includes(constant)) {
            tag(at, "internal", id, null);
          }
          const reason = info.fileConstantNoRailsEquivalent?.[name]?.[constant];
          if (reason !== undefined) tag(at, "noRailsEquivalent", id, reason, reason);
        }
      }
      for (const [name, reason] of Object.entries(info.fileNoRailsEquivalent ?? {})) {
        tag(
          { side, package: pkg, file: name, line: null },
          "noRailsEquivalent",
          null,
          reason,
          reason,
        );
      }
    }
  };

  const tests = (side: Side, manifest: TestManifest | undefined) => {
    for (const [pkg, info] of Object.entries(manifest?.packages ?? {})) {
      for (const tc of info.files.flatMap((file) => file.testCases)) {
        facts.push({
          kind: "test",
          side,
          package: pkg,
          file: side === "ts" ? packageRelative(tc.file, tsTestRoot(pkg)) : tc.file,
          line: tc.line,
          name: tc.description,
          ancestors: tc.ancestors,
          gate: tc.gate ?? null,
          pending: tc.pending === true,
          assertionCount: tc.assertionCount ?? null,
          assertionKinds: tc.assertionKinds ?? [],
        });
      }
    }
  };

  return { facts, api, tests };
}

/**
 * The Ruby side's facts, from `rails-api.json` and `rails-tests.json` alone:
 * what {@link indexFromManifests} derives for `side: "ruby"`.
 */
export function rubyManifestFacts(ruby: ApiManifest, rubyTests?: TestManifest): Fact[] {
  const { facts, api, tests } = collector(() => undefined);
  api("ruby", ruby);
  tests("ruby", rubyTests);
  return facts;
}

export function indexFromManifests(
  manifests: Manifests,
  rubyFileToTs: RubyFileToTs,
  tsTestRoot: (pkg: string) => string | undefined,
): FactIndex {
  const { facts, api, tests } = collector(tsTestRoot);
  api("ts", manifests.ts);
  api("ruby", manifests.ruby);
  tests("ts", manifests.tsTests);
  tests("ruby", manifests.rubyTests);

  const pairs = new Map<string, FilePair>();
  for (const fact of facts) {
    if (fact.side !== "ruby" || fact.kind === "test" || fact.file === "") continue;
    const key = `${fact.package}:${fact.file}`;
    if (pairs.has(key)) continue;
    const tsFile = rubyFileToTs(fact.file, fact.package);
    pairs.set(key, { package: fact.package, rubyFile: fact.file, tsFile });
  }
  return new FactIndex(facts, [...pairs.values()]);
}

interface ClassFactRef {
  id: string;
  name: string;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf-8")) as T;
}

/**
 * Reads `ts-api.json` and `rails-api.json` from an api-compare output
 * directory, and `ts-tests.json` and `rails-tests.json` from a test-compare
 * one when it is given, each once.
 */
export async function readIndex(
  apiOutputDir: string,
  rubyFileToTs: RubyFileToTs,
  tsTestRoot: (pkg: string) => string | undefined,
  testOutputDir?: string,
): Promise<FactIndex> {
  const [ts, ruby, tsTests, rubyTests] = await Promise.all([
    readJson<ApiManifest>(path.join(apiOutputDir, "ts-api.json")),
    readJson<ApiManifest>(path.join(apiOutputDir, "rails-api.json")),
    testOutputDir === undefined
      ? undefined
      : readJson<TestManifest>(path.join(testOutputDir, "ts-tests.json")),
    testOutputDir === undefined
      ? undefined
      : readJson<TestManifest>(path.join(testOutputDir, "rails-tests.json")),
  ]);
  return indexFromManifests({ ts, ruby, tsTests, rubyTests }, rubyFileToTs, tsTestRoot);
}
