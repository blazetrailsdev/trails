import * as Ast from "typescript/unstable/ast";
import type ts5 from "typescript-5";
import { tsApi } from "./ts-api.js";

export type * from "typescript/unstable/ast";
export type SyntaxKind = Ast.SyntaxKind;

/** @noRailsEquivalent PERMANENT */
export let SyntaxKind = Ast.SyntaxKind;
export let getLeadingCommentRanges = Ast.getLeadingCommentRanges;
export let isArrayLiteralExpression = Ast.isArrayLiteralExpression;
export let isArrowFunction = Ast.isArrowFunction;
export let isBinaryExpression = Ast.isBinaryExpression;
export let isBlock = Ast.isBlock;
export let isCallExpression = Ast.isCallExpression;
export let isClassDeclaration = Ast.isClassDeclaration;
export let isClassStaticBlockDeclaration = Ast.isClassStaticBlockDeclaration;
export let isEnumDeclaration = Ast.isEnumDeclaration;
export let isExportAssignment = Ast.isExportAssignment;
export let isExportDeclaration = Ast.isExportDeclaration;
export let isExpressionStatement = Ast.isExpressionStatement;
export let isExpressionWithTypeArguments = Ast.isExpressionWithTypeArguments;
export let isFunctionDeclaration = Ast.isFunctionDeclaration;
export let isFunctionExpression = Ast.isFunctionExpression;
export let isIdentifier = Ast.isIdentifier;
export let isImportDeclaration = Ast.isImportDeclaration;
export let isImportEqualsDeclaration = Ast.isImportEqualsDeclaration;
export let isInterfaceDeclaration = Ast.isInterfaceDeclaration;
export let isModuleBlock = Ast.isModuleBlock;
export let isModuleDeclaration = Ast.isModuleDeclaration;
export let isNamedImports = Ast.isNamedImports;
export let isNamespaceImport = Ast.isNamespaceImport;
export let isNoSubstitutionTemplateLiteral = Ast.isNoSubstitutionTemplateLiteral;
export let isNumericLiteral = Ast.isNumericLiteral;
export let isObjectLiteralExpression = Ast.isObjectLiteralExpression;
export let isPrefixUnaryExpression = Ast.isPrefixUnaryExpression;
export let isPropertyAccessExpression = Ast.isPropertyAccessExpression;
export let isPropertyAssignment = Ast.isPropertyAssignment;
export let isPropertyDeclaration = Ast.isPropertyDeclaration;
export let isSourceFile = Ast.isSourceFile;
export let isStringLiteral = Ast.isStringLiteral;
export let isStringLiteralLikeNode = Ast.isStringLiteralLikeNode;
export let isTypeAliasDeclaration = Ast.isTypeAliasDeclaration;
export let isVariableStatement = Ast.isVariableStatement;
export let createScanner = (skipTrivia: boolean): Ast.Scanner => Ast.createScanner(skipTrivia);

interface Parser {
  createSourceFile(fileName: string, text: string): Ast.SourceFile;
}

let parser: Parser | undefined;

/** @noRailsEquivalent PERMANENT */
export function tsParser(): Parser {
  return parser ?? tsApi();
}

interface Bindings {
  SyntaxKind: typeof SyntaxKind;
  getLeadingCommentRanges: typeof getLeadingCommentRanges;
  isArrayLiteralExpression: typeof isArrayLiteralExpression;
  isArrowFunction: typeof isArrowFunction;
  isBinaryExpression: typeof isBinaryExpression;
  isBlock: typeof isBlock;
  isCallExpression: typeof isCallExpression;
  isClassDeclaration: typeof isClassDeclaration;
  isClassStaticBlockDeclaration: typeof isClassStaticBlockDeclaration;
  isEnumDeclaration: typeof isEnumDeclaration;
  isExportAssignment: typeof isExportAssignment;
  isExportDeclaration: typeof isExportDeclaration;
  isExpressionStatement: typeof isExpressionStatement;
  isExpressionWithTypeArguments: typeof isExpressionWithTypeArguments;
  isFunctionDeclaration: typeof isFunctionDeclaration;
  isFunctionExpression: typeof isFunctionExpression;
  isIdentifier: typeof isIdentifier;
  isImportDeclaration: typeof isImportDeclaration;
  isImportEqualsDeclaration: typeof isImportEqualsDeclaration;
  isInterfaceDeclaration: typeof isInterfaceDeclaration;
  isModuleBlock: typeof isModuleBlock;
  isModuleDeclaration: typeof isModuleDeclaration;
  isNamedImports: typeof isNamedImports;
  isNamespaceImport: typeof isNamespaceImport;
  isNoSubstitutionTemplateLiteral: typeof isNoSubstitutionTemplateLiteral;
  isNumericLiteral: typeof isNumericLiteral;
  isObjectLiteralExpression: typeof isObjectLiteralExpression;
  isPrefixUnaryExpression: typeof isPrefixUnaryExpression;
  isPropertyAccessExpression: typeof isPropertyAccessExpression;
  isPropertyAssignment: typeof isPropertyAssignment;
  isPropertyDeclaration: typeof isPropertyDeclaration;
  isSourceFile: typeof isSourceFile;
  isStringLiteral: typeof isStringLiteral;
  isStringLiteralLikeNode: typeof isStringLiteralLikeNode;
  isTypeAliasDeclaration: typeof isTypeAliasDeclaration;
  isVariableStatement: typeof isVariableStatement;
  createScanner: typeof createScanner;
  parser: Parser | undefined;
}

function seat(b: Bindings): void {
  SyntaxKind = b.SyntaxKind;
  getLeadingCommentRanges = b.getLeadingCommentRanges;
  isArrayLiteralExpression = b.isArrayLiteralExpression;
  isArrowFunction = b.isArrowFunction;
  isBinaryExpression = b.isBinaryExpression;
  isBlock = b.isBlock;
  isCallExpression = b.isCallExpression;
  isClassDeclaration = b.isClassDeclaration;
  isClassStaticBlockDeclaration = b.isClassStaticBlockDeclaration;
  isEnumDeclaration = b.isEnumDeclaration;
  isExportAssignment = b.isExportAssignment;
  isExportDeclaration = b.isExportDeclaration;
  isExpressionStatement = b.isExpressionStatement;
  isExpressionWithTypeArguments = b.isExpressionWithTypeArguments;
  isFunctionDeclaration = b.isFunctionDeclaration;
  isFunctionExpression = b.isFunctionExpression;
  isIdentifier = b.isIdentifier;
  isImportDeclaration = b.isImportDeclaration;
  isImportEqualsDeclaration = b.isImportEqualsDeclaration;
  isInterfaceDeclaration = b.isInterfaceDeclaration;
  isModuleBlock = b.isModuleBlock;
  isModuleDeclaration = b.isModuleDeclaration;
  isNamedImports = b.isNamedImports;
  isNamespaceImport = b.isNamespaceImport;
  isNoSubstitutionTemplateLiteral = b.isNoSubstitutionTemplateLiteral;
  isNumericLiteral = b.isNumericLiteral;
  isObjectLiteralExpression = b.isObjectLiteralExpression;
  isPrefixUnaryExpression = b.isPrefixUnaryExpression;
  isPropertyAccessExpression = b.isPropertyAccessExpression;
  isPropertyAssignment = b.isPropertyAssignment;
  isPropertyDeclaration = b.isPropertyDeclaration;
  isSourceFile = b.isSourceFile;
  isStringLiteral = b.isStringLiteral;
  isStringLiteralLikeNode = b.isStringLiteralLikeNode;
  isTypeAliasDeclaration = b.isTypeAliasDeclaration;
  isVariableStatement = b.isVariableStatement;
  createScanner = b.createScanner;
  parser = b.parser;
}

/** @noRailsEquivalent PERMANENT */
export function withTypeScript<T>(typescript: typeof ts5, fn: () => T): T {
  const t = typescript as unknown as typeof Ast;
  const previous: Bindings = {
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
    isStringLiteralLikeNode,
    isTypeAliasDeclaration,
    isVariableStatement,
    createScanner,
    parser,
  };
  seat({
    SyntaxKind: t.SyntaxKind,
    getLeadingCommentRanges: t.getLeadingCommentRanges,
    isArrayLiteralExpression: t.isArrayLiteralExpression,
    isArrowFunction: t.isArrowFunction,
    isBinaryExpression: t.isBinaryExpression,
    isBlock: t.isBlock,
    isCallExpression: t.isCallExpression,
    isClassDeclaration: t.isClassDeclaration,
    isClassStaticBlockDeclaration: t.isClassStaticBlockDeclaration,
    isEnumDeclaration: t.isEnumDeclaration,
    isExportAssignment: t.isExportAssignment,
    isExportDeclaration: t.isExportDeclaration,
    isExpressionStatement: t.isExpressionStatement,
    isExpressionWithTypeArguments: t.isExpressionWithTypeArguments,
    isFunctionDeclaration: t.isFunctionDeclaration,
    isFunctionExpression: t.isFunctionExpression,
    isIdentifier: t.isIdentifier,
    isImportDeclaration: t.isImportDeclaration,
    isImportEqualsDeclaration: t.isImportEqualsDeclaration,
    isInterfaceDeclaration: t.isInterfaceDeclaration,
    isModuleBlock: t.isModuleBlock,
    isModuleDeclaration: t.isModuleDeclaration,
    isNamedImports: t.isNamedImports,
    isNamespaceImport: t.isNamespaceImport,
    isNoSubstitutionTemplateLiteral: t.isNoSubstitutionTemplateLiteral,
    isNumericLiteral: t.isNumericLiteral,
    isObjectLiteralExpression: t.isObjectLiteralExpression,
    isPrefixUnaryExpression: t.isPrefixUnaryExpression,
    isPropertyAccessExpression: t.isPropertyAccessExpression,
    isPropertyAssignment: t.isPropertyAssignment,
    isPropertyDeclaration: t.isPropertyDeclaration,
    isSourceFile: t.isSourceFile,
    isStringLiteral: t.isStringLiteral,
    isStringLiteralLikeNode:
      typescript.isStringLiteralLike as unknown as typeof Ast.isStringLiteralLikeNode,
    isTypeAliasDeclaration: t.isTypeAliasDeclaration,
    isVariableStatement: t.isVariableStatement,
    createScanner: (skipTrivia) =>
      typescript.createScanner(
        typescript.ScriptTarget.Latest,
        skipTrivia,
      ) as unknown as Ast.Scanner,
    parser: {
      createSourceFile: (fileName, text) =>
        typescript.createSourceFile(
          fileName,
          text,
          typescript.ScriptTarget.Latest,
          true,
        ) as unknown as Ast.SourceFile,
    },
  });
  try {
    return fn();
  } finally {
    seat(previous);
  }
}
