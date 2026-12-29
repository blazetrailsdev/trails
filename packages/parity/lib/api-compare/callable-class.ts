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

/**
 * The `apply` trap of `new Proxy(Klass, { apply(_target, _thisArg, args) { … } })`,
 * which is the body of the module method a callable class shares its name
 * with (`def self.Dimension(*args)`, `chunky_png/dimension.rb:31-38`). Its
 * third parameter is Ruby's `*args`. The trap is the method's declaration, so
 * its `@missingRailsCall` / `@missingRailsArgs` / `@inventedArm` /
 * `@missingRailsRaise` receipts sit on the trap, as a method's sit on the method, and never on the `const`
 * holding the Proxy or on the export specifier.
 */
export function callableClassApplyTrap(init: ts.Expression): ts.MethodDeclaration | undefined {
  while (ts.isAsExpression(init) || ts.isParenthesizedExpression(init)) init = init.expression;
  if (!ts.isNewExpression(init) || !ts.isIdentifier(init.expression)) return undefined;
  if (init.expression.text !== "Proxy") return undefined;
  const handler = init.arguments?.[1];
  if (handler === undefined || !ts.isObjectLiteralExpression(handler)) return undefined;
  return handler.properties.find(
    (prop): prop is ts.MethodDeclaration =>
      ts.isMethodDeclaration(prop) && ts.isIdentifier(prop.name) && prop.name.text === "apply",
  );
}
