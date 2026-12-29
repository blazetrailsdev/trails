import * as Ast from "typescript/ast";
import type ts5 from "typescript-5";
import { tsApi } from "./ts-api.js";

export type * from "typescript/ast";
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
export let isImportTypeNode = Ast.isImportTypeNode;
export let isInterfaceDeclaration = Ast.isInterfaceDeclaration;
export let isLiteralTypeNode = Ast.isLiteralTypeNode;
export let isMethodDeclaration = Ast.isMethodDeclaration;
export let isModuleBlock = Ast.isModuleBlock;
export let isModuleDeclaration = Ast.isModuleDeclaration;
export let isNamedImports = Ast.isNamedImports;
export let isNamespaceImport = Ast.isNamespaceImport;
export let isNewExpression = Ast.isNewExpression;
export let isNoSubstitutionTemplateLiteral = Ast.isNoSubstitutionTemplateLiteral;
export let isNumericLiteral = Ast.isNumericLiteral;
export let isObjectLiteralExpression = Ast.isObjectLiteralExpression;
export let isPrefixUnaryExpression = Ast.isPrefixUnaryExpression;
export let isPropertyAccessExpression = Ast.isPropertyAccessExpression;
export let isPropertyAssignment = Ast.isPropertyAssignment;
export let isPropertyDeclaration = Ast.isPropertyDeclaration;
export let isPropertySignatureDeclaration = Ast.isPropertySignatureDeclaration;
export let isSourceFile = Ast.isSourceFile;
export let isStringLiteral = Ast.isStringLiteral;
export let isStringLiteralLikeNode = Ast.isStringLiteralLikeNode;
export let isTypeAliasDeclaration = Ast.isTypeAliasDeclaration;
export let isTypeLiteralNode = Ast.isTypeLiteralNode;
export let isTypeReferenceNode = Ast.isTypeReferenceNode;
export let isVariableStatement = Ast.isVariableStatement;
export let createScanner = (skipTrivia: boolean): Ast.Scanner => Ast.createScanner(skipTrivia);

interface Parser {
  createSourceFile(fileName: string, text: string): { sourceFile: Ast.SourceFile } & Disposable;
}

let parser: Parser | undefined;

/** @noRailsEquivalent PERMANENT */
export function tsParser(): Parser {
  return parser ?? tsApi();
}

/** @noRailsEquivalent PERMANENT */
export function hasParseError(sourceFile: Ast.SourceFile): boolean {
  if ("parseDiagnostics" in sourceFile) {
    return (sourceFile.parseDiagnostics as readonly unknown[]).length > 0;
  }
  return (sourceFile.flags & Ast.NodeFlags.ThisNodeOrAnySubNodesHasError) !== 0;
}

function current() {
  return {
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
    isImportTypeNode,
    isInterfaceDeclaration,
    isLiteralTypeNode,
    isMethodDeclaration,
    isModuleBlock,
    isModuleDeclaration,
    isNamedImports,
    isNamespaceImport,
    isNewExpression,
    isNoSubstitutionTemplateLiteral,
    isNumericLiteral,
    isObjectLiteralExpression,
    isPrefixUnaryExpression,
    isPropertyAccessExpression,
    isPropertyAssignment,
    isPropertyDeclaration,
    isPropertySignatureDeclaration,
    isSourceFile,
    isStringLiteral,
    isStringLiteralLikeNode,
    isTypeAliasDeclaration,
    isTypeLiteralNode,
    isTypeReferenceNode,
    isVariableStatement,
    createScanner,
    parser,
  };
}

type Bindings = ReturnType<typeof current>;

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
  isImportTypeNode = b.isImportTypeNode;
  isInterfaceDeclaration = b.isInterfaceDeclaration;
  isLiteralTypeNode = b.isLiteralTypeNode;
  isMethodDeclaration = b.isMethodDeclaration;
  isModuleBlock = b.isModuleBlock;
  isModuleDeclaration = b.isModuleDeclaration;
  isNamedImports = b.isNamedImports;
  isNamespaceImport = b.isNamespaceImport;
  isNewExpression = b.isNewExpression;
  isNoSubstitutionTemplateLiteral = b.isNoSubstitutionTemplateLiteral;
  isNumericLiteral = b.isNumericLiteral;
  isObjectLiteralExpression = b.isObjectLiteralExpression;
  isPrefixUnaryExpression = b.isPrefixUnaryExpression;
  isPropertyAccessExpression = b.isPropertyAccessExpression;
  isPropertyAssignment = b.isPropertyAssignment;
  isPropertyDeclaration = b.isPropertyDeclaration;
  isPropertySignatureDeclaration = b.isPropertySignatureDeclaration;
  isSourceFile = b.isSourceFile;
  isStringLiteral = b.isStringLiteral;
  isStringLiteralLikeNode = b.isStringLiteralLikeNode;
  isTypeAliasDeclaration = b.isTypeAliasDeclaration;
  isTypeLiteralNode = b.isTypeLiteralNode;
  isTypeReferenceNode = b.isTypeReferenceNode;
  isVariableStatement = b.isVariableStatement;
  createScanner = b.createScanner;
  parser = b.parser;
}

/** @noRailsEquivalent PERMANENT */
export function withTypeScript<T>(typescript: typeof ts5, fn: () => T): T {
  const t = typescript as unknown as typeof Ast;
  const previous = current();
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
    isImportTypeNode: t.isImportTypeNode,
    isInterfaceDeclaration: t.isInterfaceDeclaration,
    isLiteralTypeNode: t.isLiteralTypeNode,
    isMethodDeclaration: t.isMethodDeclaration,
    isModuleBlock: t.isModuleBlock,
    isModuleDeclaration: t.isModuleDeclaration,
    isNamedImports: t.isNamedImports,
    isNamespaceImport: t.isNamespaceImport,
    isNewExpression: t.isNewExpression,
    isNoSubstitutionTemplateLiteral: t.isNoSubstitutionTemplateLiteral,
    isNumericLiteral: t.isNumericLiteral,
    isObjectLiteralExpression: t.isObjectLiteralExpression,
    isPrefixUnaryExpression: t.isPrefixUnaryExpression,
    isPropertyAccessExpression: t.isPropertyAccessExpression,
    isPropertyAssignment: t.isPropertyAssignment,
    isPropertyDeclaration: t.isPropertyDeclaration,
    isPropertySignatureDeclaration:
      typescript.isPropertySignature as unknown as typeof Ast.isPropertySignatureDeclaration,
    isSourceFile: t.isSourceFile,
    isStringLiteral: t.isStringLiteral,
    isStringLiteralLikeNode:
      typescript.isStringLiteralLike as unknown as typeof Ast.isStringLiteralLikeNode,
    isTypeAliasDeclaration: t.isTypeAliasDeclaration,
    isTypeLiteralNode: t.isTypeLiteralNode,
    isTypeReferenceNode: t.isTypeReferenceNode,
    isVariableStatement: t.isVariableStatement,
    createScanner: (skipTrivia) =>
      typescript.createScanner(
        typescript.ScriptTarget.Latest,
        skipTrivia,
      ) as unknown as Ast.Scanner,
    parser: {
      createSourceFile: (fileName, text) => ({
        sourceFile: typescript.createSourceFile(
          fileName,
          text,
          typescript.ScriptTarget.Latest,
          true,
        ) as unknown as Ast.SourceFile,
        [Symbol.dispose]() {},
      }),
    },
  });
  try {
    return fn();
  } finally {
    seat(previous);
  }
}
