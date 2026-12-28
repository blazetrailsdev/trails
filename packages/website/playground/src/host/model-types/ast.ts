import ts from "typescript-5";

/**
 * `typescript/ast` for activerecord-cli's model virtualizer and
 * `db/schema.ts` reader, over
 * TypeScript 5's parser: TypeScript 7 parses through its native binary, which
 * a browser cannot run. Node shapes match; `SyntaxKind` numbering does not, so
 * every kind the virtualizer compares comes from here too.
 */
export const {
  NodeFlags,
  SyntaxKind,
  getLeadingCommentRanges,
  isArrayLiteralExpression,
  isArrowFunction,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isClassDeclaration,
  isClassStaticBlockDeclaration,
  isEnumDeclaration,
  isExportAssignment,
  isExportDeclaration,
  isExpressionStatement,
  isExpressionWithTypeArguments,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNamedImports,
  isNamespaceImport,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isObjectLiteralExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isSourceFile,
  isStringLiteral,
  isTypeAliasDeclaration,
  isVariableStatement,
} = ts;

export const isStringLiteralLikeNode = ts.isStringLiteralLike;

export function createScanner(skipTrivia: boolean): ts.Scanner {
  return ts.createScanner(ts.ScriptTarget.Latest, skipTrivia);
}
