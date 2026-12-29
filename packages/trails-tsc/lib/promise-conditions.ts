import type ts from "typescript-5";

const PROMISE_CONDITION = 2801;

export function promiseConditionDiagnostics(
  tsLib: typeof ts,
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
): ts.Diagnostic[] {
  return conditionsOf(tsLib, sourceFile)
    .filter((node) => includesPromise(checker.getTypeAtLocation(node), checker))
    .map((node) => ({
      file: sourceFile,
      start: node.getStart(sourceFile),
      length: node.getWidth(sourceFile),
      code: PROMISE_CONDITION,
      category: tsLib.DiagnosticCategory.Error,
      messageText:
        "This condition is a promise, which is always true. Did you forget to use 'await'?",
    }));
}

function conditionsOf(tsLib: typeof ts, sourceFile: ts.SourceFile): ts.Expression[] {
  const found = new Set<ts.Expression>();
  const isLogical = (node: ts.Node): node is ts.BinaryExpression =>
    tsLib.isBinaryExpression(node) &&
    (node.operatorToken.kind === tsLib.SyntaxKind.AmpersandAmpersandToken ||
      node.operatorToken.kind === tsLib.SyntaxKind.BarBarToken);
  const read = (node: ts.Expression): void => {
    if (tsLib.isParenthesizedExpression(node)) return read(node.expression);
    if (isLogical(node)) return read(node.right);
    if (!tsLib.isPrefixUnaryExpression(node)) found.add(node);
  };
  const visit = (node: ts.Node): void => {
    if (tsLib.isIfStatement(node) || tsLib.isWhileStatement(node) || tsLib.isDoStatement(node)) {
      read(node.expression);
    } else if (tsLib.isForStatement(node)) {
      if (node.condition) read(node.condition);
    } else if (tsLib.isConditionalExpression(node)) {
      read(node.condition);
    } else if (tsLib.isPrefixUnaryExpression(node)) {
      if (node.operator === tsLib.SyntaxKind.ExclamationToken) read(node.operand);
    } else if (isLogical(node)) {
      read(node.left);
    }
    tsLib.forEachChild(node, visit);
  };
  visit(sourceFile);
  return [...found];
}

function includesPromise(type: ts.Type, checker: ts.TypeChecker): boolean {
  if (type.isUnion()) return type.types.some((part) => includesPromise(part, checker));
  if (type.getSymbol()?.name === "Promise") return true;
  const declared = (type as ts.TypeReference).target ?? type;
  return (
    declared.isClassOrInterface() &&
    checker.getBaseTypes(declared).some((base) => includesPromise(base, checker))
  );
}
