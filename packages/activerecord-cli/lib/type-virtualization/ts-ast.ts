import * as Ast from "typescript/unstable/ast";
import type ts5 from "typescript-5";
import { tsApi } from "./ts-api.js";

export type * from "typescript/unstable/ast";

/** @noRailsEquivalent PERMANENT */
export let SyntaxKind = Ast.SyntaxKind;
export type SyntaxKind = Ast.SyntaxKind;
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

let parser: { createSourceFile(fileName: string, text: string): Ast.SourceFile } | undefined;

/** @noRailsEquivalent PERMANENT */
export function tsParser(): { createSourceFile(fileName: string, text: string): Ast.SourceFile } {
  return (parser ??= tsApi());
}

/** @noRailsEquivalent PERMANENT */
export function useTypeScript(typescript: typeof ts5): void {
  const t = typescript as unknown as typeof Ast;
  SyntaxKind = t.SyntaxKind;
  getLeadingCommentRanges = t.getLeadingCommentRanges;
  isArrayLiteralExpression = t.isArrayLiteralExpression;
  isArrowFunction = t.isArrowFunction;
  isBinaryExpression = t.isBinaryExpression;
  isBlock = t.isBlock;
  isCallExpression = t.isCallExpression;
  isClassDeclaration = t.isClassDeclaration;
  isClassStaticBlockDeclaration = t.isClassStaticBlockDeclaration;
  isEnumDeclaration = t.isEnumDeclaration;
  isExportAssignment = t.isExportAssignment;
  isExportDeclaration = t.isExportDeclaration;
  isExpressionStatement = t.isExpressionStatement;
  isExpressionWithTypeArguments = t.isExpressionWithTypeArguments;
  isFunctionDeclaration = t.isFunctionDeclaration;
  isFunctionExpression = t.isFunctionExpression;
  isIdentifier = t.isIdentifier;
  isImportDeclaration = t.isImportDeclaration;
  isImportEqualsDeclaration = t.isImportEqualsDeclaration;
  isInterfaceDeclaration = t.isInterfaceDeclaration;
  isModuleBlock = t.isModuleBlock;
  isModuleDeclaration = t.isModuleDeclaration;
  isNamedImports = t.isNamedImports;
  isNamespaceImport = t.isNamespaceImport;
  isNoSubstitutionTemplateLiteral = t.isNoSubstitutionTemplateLiteral;
  isNumericLiteral = t.isNumericLiteral;
  isObjectLiteralExpression = t.isObjectLiteralExpression;
  isPrefixUnaryExpression = t.isPrefixUnaryExpression;
  isPropertyAccessExpression = t.isPropertyAccessExpression;
  isPropertyAssignment = t.isPropertyAssignment;
  isPropertyDeclaration = t.isPropertyDeclaration;
  isSourceFile = t.isSourceFile;
  isStringLiteral = t.isStringLiteral;
  isStringLiteralLikeNode =
    typescript.isStringLiteralLike as unknown as typeof Ast.isStringLiteralLikeNode;
  isTypeAliasDeclaration = t.isTypeAliasDeclaration;
  isVariableStatement = t.isVariableStatement;
  createScanner = (skipTrivia) =>
    typescript.createScanner(typescript.ScriptTarget.Latest, skipTrivia) as unknown as Ast.Scanner;
  parser = {
    createSourceFile: (fileName: string, text: string) =>
      typescript.createSourceFile(
        fileName,
        text,
        typescript.ScriptTarget.Latest,
        true,
      ) as unknown as Ast.SourceFile,
  };
}
