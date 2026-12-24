import * as ts from "./ts-ast.js";

/** @noRailsEquivalent PERMANENT */
export function readTimeZoneAwareAttributes(
  files: readonly (readonly [fileName: string, text: string])[],
): boolean | undefined {
  let value: boolean | undefined = true;
  for (const [file, text] of files) {
    const assigned: [string, ts.Expression][] = [];
    const visit = (node: ts.Node): void => {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left)
      ) {
        assigned.push([node.left.name.text, node.right]);
      }
      node.forEachChild(visit);
    };
    using retained = ts.tsParser().createSourceFile(file, text);
    visit(retained.sourceFile);
    for (const [name, right] of assigned) {
      if (name === "timeZoneAwareTypes") return undefined;
      if (name !== "timeZoneAwareAttributes") continue;
      if (right.kind === ts.SyntaxKind.TrueKeyword) value = true;
      else if (right.kind === ts.SyntaxKind.FalseKeyword) value = false;
      else return undefined;
    }
  }
  return value;
}
