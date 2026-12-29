import * as ts from "./ts-ast.js";
import { File } from "@blazetrails/ruby-compat/file";

/** @noRailsEquivalent PERMANENT */
export type UrlHelpersIncluded = Map<string, string>;

/** @noRailsEquivalent PERMANENT */
export const ROUTES_AUGMENTATION = /\/\.trails\/routes-augmentation\.d\.ts$/u;

/** @noRailsEquivalent PERMANENT */
export function readUrlHelpersIncluded(
  sf: ts.SourceFile,
  out: UrlHelpersIncluded = new Map(),
): UrlHelpersIncluded {
  const dir = File.dirname(sf.fileName);
  for (const stmt of sf.statements) {
    if (!ts.isInterfaceDeclaration(stmt) || stmt.name.text !== "UrlHelpersIncluded") continue;
    for (const member of stmt.members) {
      if (!ts.isPropertySignatureDeclaration(member) || !ts.isStringLiteral(member.name)) continue;
      if (!member.type) continue;
      const [file, name] = member.name.text.split("#");
      out.set(
        `${File.expandPath(file.replace(/\.js$/, ".ts"), dir)}#${name}`,
        member.type.getText(sf),
      );
    }
  }
  return out;
}

/** @noRailsEquivalent PERMANENT */
export function urlHelpersInterfaces(
  included: UrlHelpersIncluded | undefined,
  filePath: string,
): string[] {
  return [...(included ?? [])].flatMap(([key, members]) =>
    key.startsWith(`${filePath}#`)
      ? [`interface ${key.slice(filePath.length + 1)} ${members}`]
      : [],
  );
}
