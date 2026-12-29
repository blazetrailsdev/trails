import type ts from "typescript-5";
import type { LineMapping } from "@blazetrails/tse-compiler";

const PROMISE_CONDITION = 2801;

export function promiseConditionDiagnostics(
  tsLib: typeof ts,
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
): ts.Diagnostic[] {
  return conditionsOf(tsLib, sourceFile)
    .filter((node) => includesPromise(checker.getTypeAtLocation(node), checker))
    .map((node) => {
      const start = node.getStart(sourceFile);
      return {
        file: sourceFile,
        start,
        length: node.end - start,
        code: PROMISE_CONDITION,
        category: tsLib.DiagnosticCategory.Error,
        messageText:
          "This condition is a promise, which is always true. Did you forget to use 'await'?",
      };
    });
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
  const declared = (type as Partial<ts.TypeReference>).target ?? type;
  return (
    declared.isClassOrInterface() &&
    checker.getBaseTypes(declared).some((base) => includesPromise(base, checker))
  );
}

export function tseDiagnostic(
  tsLib: typeof ts,
  d: ts.Diagnostic,
  source: string,
  mappings: readonly LineMapping[],
): ts.Diagnostic {
  if (d.file === undefined || d.start === undefined) return d;
  const starts = tsLib.createSourceFile("", source, tsLib.ScriptTarget.Latest).getLineStarts();
  const toSource = (pos: number): number | undefined => {
    const { line, character } = d.file!.getLineAndCharacterOfPosition(pos);
    const segments = mappings.filter((m) => m.genLine === line);
    if (segments.length === 0) return undefined;
    const after = segments.findIndex((m) => (m.genCol ?? 0) > character);
    const i = Math.max(0, (after === -1 ? segments.length : after) - 1);
    const { srcLine, genCol = 0, srcCol = 0 } = segments[i];
    const next = segments[i + 1];
    const column = srcCol + Math.max(0, character - genCol);
    if (next?.srcLine === srcLine) return starts[srcLine] + Math.min(column, next.srcCol ?? 0);
    return starts[srcLine] + (i > 0 ? srcCol : column);
  };
  const start = toSource(d.start);
  if (start === undefined) return d;
  const end = toSource(d.start + (d.length ?? 0)) ?? start;
  return { ...d, start, length: Math.max(0, end - start) };
}
