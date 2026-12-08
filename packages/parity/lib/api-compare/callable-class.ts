import * as ts from "typescript-5";

/**
 * A Ruby class whose module also defines a method of the same name
 * (`ChunkyPNG::Dimension` and `ChunkyPNG.Dimension(...)`,
 * `chunky_png/dimension.rb:31,68`). One JS binding has to be both, so the
 * class is declared unexported and exported under its own name through a
 * `Proxy` whose `apply` trap is the method:
 * `const F = new Proxy(Name, { apply }); export { F as Name }`.
 */
export function isExportedAsCallableClass(
  node: ts.ClassDeclaration,
  sourceFile: ts.SourceFile,
): boolean {
  const name = node.name?.text;
  if (name === undefined) return false;
  const proxies = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      let init = decl.initializer;
      while (init && (ts.isAsExpression(init) || ts.isParenthesizedExpression(init))) {
        init = init.expression;
      }
      if (!init || !ts.isNewExpression(init) || !ts.isIdentifier(decl.name)) continue;
      if (!ts.isIdentifier(init.expression) || init.expression.text !== "Proxy") continue;
      const target = init.arguments?.[0];
      if (target && ts.isIdentifier(target) && target.text === name) proxies.add(decl.name.text);
    }
  }
  return sourceFile.statements.some(
    (stmt) =>
      ts.isExportDeclaration(stmt) &&
      stmt.exportClause !== undefined &&
      ts.isNamedExports(stmt.exportClause) &&
      stmt.exportClause.elements.some(
        (el) => el.name.text === name && proxies.has((el.propertyName ?? el.name).text),
      ),
  );
}
