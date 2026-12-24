import * as ts from "typescript/ast";
import { computeLineStarts } from "typescript/ast/scanner";
import { DiagnosticCategory, type Checker, type Diagnostic, type Type } from "typescript/sync";

const PROMISE_CONDITION = 2801;

export function promiseConditionDiagnostics(
  sourceFiles: readonly ts.SourceFile[],
  checker: Checker,
): Diagnostic[] {
  const conditions = sourceFiles.flatMap((sourceFile) =>
    conditionsOf(sourceFile).map((node) => ({ sourceFile, node })),
  );
  if (conditions.length === 0) return [];
  const types = checker.getTypeAtLocation(conditions.map(({ node }) => node));
  return conditions.flatMap(({ sourceFile, node }, i) =>
    includesPromise(types[i], checker) ? [diagnostic(sourceFile, node)] : [],
  );
}

function conditionsOf(sourceFile: ts.SourceFile): ts.Expression[] {
  const found = new Set<ts.Expression>();
  const read = (node: ts.Expression): void => {
    if (ts.isParenthesizedExpression(node)) return read(node.expression);
    if (isLogical(node)) return read(node.right);
    if (!ts.isPrefixUnaryExpression(node)) found.add(node);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isIfStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node)) {
      read(node.expression);
    } else if (ts.isForStatement(node)) {
      if (node.condition) read(node.condition);
    } else if (ts.isConditionalExpression(node)) {
      read(node.condition);
    } else if (ts.isPrefixUnaryExpression(node)) {
      if (node.operator === ts.SyntaxKind.ExclamationToken) read(node.operand);
    } else if (isLogical(node)) {
      read(node.left);
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return [...found];
}

function isLogical(node: ts.Node): node is ts.BinaryExpression {
  return (
    ts.isBinaryExpression(node) &&
    (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  );
}

function includesPromise(type: Type, checker: Checker): boolean {
  if (type.isUnionType()) return type.getTypes().some((part) => includesPromise(part, checker));
  if (type.getSymbol()?.name === "Promise") return true;
  const declared = type.isTypeReference() ? type.getTarget() : type;
  return (
    declared.isClassOrInterface() &&
    checker.getBaseTypes(declared).some((base) => includesPromise(base, checker))
  );
}

function diagnostic(sourceFile: ts.SourceFile, node: ts.Expression): Diagnostic {
  const lineStarts = computeLineStarts(sourceFile.text);
  const position = (pos: number): { line: number; character: number } => {
    let line = lineStarts.findIndex((start) => start > pos) - 1;
    if (line < 0) line = lineStarts.length - 1;
    return { line, character: pos - lineStarts[line] };
  };
  const pos = node.getStart(sourceFile);
  const startPosition = position(pos);
  const endPosition = position(node.end);
  return {
    fileName: sourceFile.fileName,
    pos,
    end: node.end,
    code: PROMISE_CONDITION,
    category: DiagnosticCategory.Error,
    text: "This condition is a promise, which is always true. Did you forget to use 'await'?",
    startPosition,
    endPosition,
    sourceLines: lineStarts.slice(startPosition.line, endPosition.line + 1).map((start, i) => ({
      line: startPosition.line + i,
      text: sourceFile.text.slice(start, lineStarts[startPosition.line + i + 1]),
    })),
  };
}
