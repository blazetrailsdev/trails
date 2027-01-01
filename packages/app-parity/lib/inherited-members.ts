import * as ts from "typescript-5";
import { File } from "./sibling.js";

export interface Override {
  base: readonly [name: string, module: string];
  isStatic: boolean;
  name: string;
}

export type Setter = "super" | "refusedSuper" | "reflect";

export interface InheritedMember {
  isAccessor: boolean;
  isCallable: boolean;
  isPrivate: boolean;
  isController: boolean;
  isMethodRefused: boolean;
  isGetterRefused: boolean;
  setter: Setter | null;
}

export const overrideKey = ({ base, isStatic, name }: Override): string =>
  [...base, isStatic, name].join(" ");

const OPTIONS: ts.CompilerOptions = {
  module: ts.ModuleKind.Node16,
  target: ts.ScriptTarget.ESNext,
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  types: [],
};

function programOf(file: string, lines: readonly string[], oldProgram?: ts.Program) {
  const host = ts.createCompilerHost(OPTIONS);
  const source = ts.createSourceFile(file, lines.join("\n"), ts.ScriptTarget.ESNext, true);
  const { getSourceFile } = host;
  host.getSourceFile = (name, ...rest) =>
    name === file ? source : getSourceFile.call(host, name, ...rest);
  return { source, program: ts.createProgram([file], OPTIONS, host, oldProgram) };
}

export function inheritedMembers(
  tsRoot: string,
  overrides: Iterable<Override>,
): Map<string, InheritedMember> {
  const file = File.join(tsRoot, "trails-parity-inherited-members.mts");
  const host = ts.createCompilerHost(OPTIONS);
  const installed = new Map<string, boolean>();
  const isInstalled = (module: string): boolean => {
    const mode = ts.ModuleKind.ESNext;
    const read = () =>
      ts.resolveModuleName(module, file, OPTIONS, host, undefined, undefined, mode)
        .resolvedModule !== undefined;
    if (!installed.has(module)) installed.set(module, read());
    return installed.get(module)!;
  };
  const wanted = new Map([...overrides].map((override) => [overrideKey(override), override]));
  const found = [...wanted.values()].filter(({ base: [, module] }) => isInstalled(module));
  if (found.length === 0) return new Map();

  const bases = [...new Map(found.map(({ base }) => [base.join(" "), base])).values()];
  const aliases = new Map(
    bases.map(([name, module], i) => [`${name} ${module}`, name.replace(/^\w+/, `base${i}`)]),
  );
  const aliasOf = ({ base }: Override): string => aliases.get(base.join(" "))!;
  const imports = bases.map(([name, module], i) => {
    return `import { ${name.split(".")[0]} as base${i} } from "${module}";`;
  });
  const named = [...aliases.values()].map((alias, i) => `const class${i} = ${alias};`);
  const first = programOf(file, [...imports, ...named]);
  const checker = first.program.getTypeChecker();
  const classes = new Map<string, ts.Type>();
  for (const statement of first.source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const { name, initializer } = statement.declarationList.declarations[0];
    classes.set(initializer!.getText(first.source), checker.getTypeAtLocation(name));
  }
  const members = found.flatMap((override) => {
    const type = classes.get(aliasOf(override))!;
    const construct = type.getConstructSignatures()[0];
    const owner = override.isStatic ? type : construct?.getReturnType();
    const member = owner && checker.getPropertyOfType(owner, override.name);
    const isMarked = (flag: ts.ModifierFlags): boolean =>
      (member?.declarations ?? []).some((node) => (ts.getCombinedModifierFlags(node) & flag) !== 0);
    const isPrivate = isMarked(ts.ModifierFlags.Private);
    if (!member || (member.flags & ts.SymbolFlags.Method && !isPrivate)) return [];
    const read = checker.getNonNullableType(checker.getTypeOfSymbol(member));
    const isCallable = read.getCallSignatures().length > 0;
    const isAccessor = (member.flags & ts.SymbolFlags.Accessor) !== 0;
    const isController = checker.getPropertyOfType(owner, "processAction") !== undefined;
    const isReadonly = isMarked(ts.ModifierFlags.Readonly);
    return [{ override, isReadonly, isCallable, isAccessor, isPrivate, isController }];
  });
  if (members.length === 0) return new Map();

  const probes = members.flatMap(({ override }, i) => {
    const lead = override.isStatic ? "static " : "";
    const { name } = override;
    return [
      `class Method${i} extends ${aliasOf(override)} {`,
      `  ${lead}${name}(..._args: unknown[]): never { throw 0; } }`,
      `class Getter${i} extends ${aliasOf(override)} {`,
      `  ${lead}get ${name}(): never { throw 0; } }`,
      `class Writer${i} extends ${aliasOf(override)} { ${lead}get ${name}(): never { throw 0; }`,
      `  ${lead}set ${name}(value: any) { super.${name} = value; } }`,
    ];
  });
  const { source, program } = programOf(file, [...imports, ...probes], first.program);
  const refused = new Map<number, number[]>();
  for (const { start, code } of program.getSemanticDiagnostics(source)) {
    const line = source.getLineAndCharacterOfPosition(start!).line - imports.length;
    const isMember = line % 2 === 1;
    if (!isMember && !CLASS_SIDE.includes(code)) continue;
    const probe = line - Number(isMember);
    refused.set(probe, [...(refused.get(probe) ?? []), code]);
  }
  const setterOf = ({ override, isReadonly, isAccessor }: (typeof members)[number], i: number) => {
    const codes = refused.get(6 * i + 4) ?? [];
    if (isReadonly || codes.some((code) => code !== SUPER_FIELD)) return null;
    if (override.isStatic && !isAccessor) return "reflect";
    return codes.length > 0 ? "refusedSuper" : "super";
  };
  return new Map(
    members.map(({ override, isReadonly, ...member }, i) => [
      overrideKey(override),
      {
        ...member,
        isMethodRefused: refused.has(6 * i),
        isGetterRefused: refused.has(6 * i + 2),
        setter: setterOf({ override, isReadonly, ...member }, i),
      },
    ]),
  );
}

const CLASS_SIDE = [2415, 2417];
const SUPER_FIELD = 2855;
