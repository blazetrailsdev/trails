import * as ts from "typescript-5";
import { unwrap } from "./controllers.js";
import { exportedName } from "./conventions.js";

const isMarked = (node: ts.Node, kind: ts.SyntaxKind): boolean =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((mod) => mod.kind === kind);

export function exportedNames(sf: ts.SourceFile): string[] {
  return sf.statements.flatMap((stmt) => {
    if (ts.isExportDeclaration(stmt)) {
      const { exportClause: clause } = stmt;
      if (clause === undefined) return [];
      const named = ts.isNamedExports(clause) ? [...clause.elements] : [clause];
      return named.map(({ name }) => name.text);
    }
    if (!isMarked(stmt, ts.SyntaxKind.ExportKeyword)) return [];
    const list = ts.isVariableStatement(stmt) ? stmt.declarationList.declarations : [stmt];
    return list.flatMap((node) => {
      const { name } = node as { name?: ts.Node };
      return name && ts.isIdentifier(name) ? [name.text] : [];
    });
  });
}

export function staticClasses(sf: ts.SourceFile): Map<string, ts.ClassLikeDeclaration> {
  const local = new Map<string, ts.ClassLikeDeclaration>();
  const seats = new Map<string, ts.ClassLikeDeclaration>();
  const classOf = (value: ts.Expression): ts.ClassLikeDeclaration | undefined => {
    const node = unwrap(value);
    if (ts.isIdentifier(node)) return local.get(node.text);
    return ts.isClassExpression(node) ? node : undefined;
  };
  const seat = (path: string, value: ts.Expression, within: readonly ts.Node[]): void => {
    const klass = classOf(value);
    if (klass === undefined || within.includes(klass)) return;
    seats.set(path, klass);
    read(path, klass, within);
  };
  const read = (path: string, klass: ts.ClassLikeDeclaration, within: readonly ts.Node[]): void => {
    for (const m of klass.members) {
      if (!ts.isPropertyDeclaration(m) || !m.initializer || !ts.isIdentifier(m.name)) continue;
      if (!isMarked(m, ts.SyntaxKind.StaticKeyword)) continue;
      seat(`${path}::${m.name.text}`, m.initializer, [...within, klass]);
    }
  };
  for (const stmt of sf.statements) {
    if (ts.isClassDeclaration(stmt) && stmt.name) local.set(stmt.name.text, stmt);
    if (!ts.isVariableStatement(stmt)) continue;
    for (const { name, initializer } of stmt.declarationList.declarations) {
      const klass = initializer && classOf(initializer);
      if (klass && ts.isIdentifier(name)) local.set(name.text, klass);
    }
  }
  for (const [name, klass] of local) read(name, klass, []);
  for (const stmt of sf.statements) {
    if (!ts.isExpressionStatement(stmt) || !ts.isCallExpression(stmt.expression)) continue;
    const { expression, arguments: args } = stmt.expression;
    const [owner, id, value] = args;
    if (expression.getText(sf).split(".").at(-1) !== "constSet" || !value) continue;
    if (!ts.isStringLiteral(id)) continue;
    seat(`${owner.getText(sf).replaceAll(".", "::")}::${id.text}`, value, []);
  }
  return seats;
}

export function seatOf(
  owner: string,
  rubyOwners: readonly string[],
  declared: readonly string[],
  seats: readonly string[],
): string | undefined {
  const path = owner.split("::");
  return path
    .map((_, i) => {
      const outer = exportedName(path.slice(0, i).join("::"), rubyOwners, declared);
      return [outer, ...path.slice(i)].join("::");
    })
    .find((name, i) => i > 0 && seats.includes(name));
}
