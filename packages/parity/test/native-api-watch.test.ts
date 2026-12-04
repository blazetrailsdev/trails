import ts from "typescript-6";
import { describe, expect, it } from "vitest";
import * as barrel from "@blazetrails/ruby-compat";
import * as enumerable from "../../ruby-compat/lib/enumerable.js";
import { NATIVE_API_WATCH } from "../lib/ruby-compat-native-apis.js";

const ROOT_TSCONFIG = new URL("../../../tsconfig.json", import.meta.url).pathname;

function rootLib(): string[] {
  const { config } = ts.readConfigFile(ROOT_TSCONFIG, ts.sys.readFile);
  return (config.compilerOptions.lib as string[]).map((l) => `lib.${l.toLowerCase()}.d.ts`);
}

function runtimeHas(path: string): boolean {
  let value: unknown = globalThis;
  for (const segment of path.split(".")) {
    if (value == null) return false;
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === "function";
}

const CONTROL = "Array.prototype.map";

function libHas(paths: readonly string[]): Set<string> {
  const files = new Map(paths.map((p, i) => [`/watch/${i}.ts`, `export const x = ${p};\n`]));
  const options: ts.CompilerOptions = { lib: rootLib(), noEmit: true, strict: true, types: [] };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile;
  host.getSourceFile = (name, version) => {
    const text = files.get(name);
    return text === undefined
      ? getSourceFile(name, version)
      : ts.createSourceFile(name, text, version);
  };
  host.fileExists = (name) => files.has(name) || ts.sys.fileExists(name);
  const program = ts.createProgram([...files.keys()], options, host);
  const setup = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()];
  if (setup.length > 0) {
    throw new Error(
      setup.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")).join("\n"),
    );
  }
  const found = new Set<string>();
  [...files.keys()].forEach((name, i) => {
    if (program.getSemanticDiagnostics(program.getSourceFile(name)).length === 0)
      found.add(paths[i]);
  });
  return found;
}

describe("NATIVE_API_WATCH", () => {
  it("names a ruby-compat export in every row", () => {
    const missing = NATIVE_API_WATCH.filter(
      ({ helper }) => !(helper in barrel) && !(helper in enumerable),
    );
    expect(missing).toEqual([]);
  });

  it("reds when a shadowed native API becomes available unacknowledged", () => {
    const inLib = libHas([CONTROL, ...NATIVE_API_WATCH.map(({ native }) => native)]);
    expect(inLib.has(CONTROL), "the lib probe resolves nothing").toBe(true);
    const fresh = NATIVE_API_WATCH.filter(
      ({ native, acknowledged }) =>
        acknowledged === undefined && inLib.has(native) && runtimeHas(native),
    ).map(({ helper, native }) => `${helper} → ${native}`);
    expect(
      fresh,
      "re-check each helper: credit and sweep the native form, or record `@nativeForm none`, then set `acknowledged`",
    ).toEqual([]);
  });
});
