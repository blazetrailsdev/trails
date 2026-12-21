import * as ts from "typescript-5";

/**
 * The object literal an uninitialized `export let X` is assigned under a
 * top-level runtime guard (`if (rbObjRespondTo(Process, "fork")) { X = { … }; }`),
 * the port of a Ruby module defined inside an `if`
 * (`connection_pool/fork.rb:2-35`). Only a lone such assignment counts, and
 * only as a statement of a top-level `if`'s arms, never inside a function.
 */
export function guardedAssignment(
  sourceFile: ts.SourceFile,
  name: string,
): ts.Expression | undefined {
  const found: ts.Expression[] = [];
  const visitArm = (node: ts.Statement | undefined): void => {
    if (node === undefined) return;
    if (ts.isBlock(node)) {
      node.statements.forEach(visitArm);
    } else if (ts.isIfStatement(node)) {
      visitArm(node.thenStatement);
      visitArm(node.elseStatement);
    } else if (
      ts.isExpressionStatement(node) &&
      ts.isBinaryExpression(node.expression) &&
      node.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.expression.left) &&
      node.expression.left.text === name &&
      ts.isObjectLiteralExpression(node.expression.right)
    ) {
      found.push(node.expression.right);
    }
  };
  for (const stmt of sourceFile.statements) if (ts.isIfStatement(stmt)) visitArm(stmt);
  return found.length === 1 ? found[0] : undefined;
}

/**
 * Whether `name` is an uninitialized `export let` whose only value is a
 * {@link guardedAssignment}: a constant Ruby defines under a runtime guard,
 * which is unset wherever the guard is false (`connection_pool/fork.rb:2`).
 */
export function isGuardedExport(source: string, name: string): boolean {
  if (!/\bexport\s+(?:declare\s+)?let\b/.test(source)) return false;
  const sourceFile = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest);
  const declared = sourceFile.statements.some(
    (stmt) =>
      ts.isVariableStatement(stmt) &&
      stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true &&
      (stmt.declarationList.flags & ts.NodeFlags.Let) !== 0 &&
      stmt.declarationList.declarations.some(
        (d) => ts.isIdentifier(d.name) && d.name.text === name && d.initializer === undefined,
      ),
  );
  return declared && guardedAssignment(sourceFile, name) !== undefined;
}
