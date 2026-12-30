import * as ts from "./ts-ast.js";
import { File } from "@blazetrails/ruby-compat/file";
import { computeRelativeImport } from "./auto-import.js";
import { declarationsOf, isImported, type Link, type Linked } from "./module-links.js";
import { lastName, namesIn, nodesIn, readCall, type RuntimeCall } from "./walker.js";

type Hook = Pick<ts.MethodDeclaration, "body"> & { receiver: string };

function includedModules(
  statements: readonly ts.Statement[],
  receiver: string,
): (readonly ts.Expression[])[] {
  return statements.map((statement) => {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression))
      return [];
    const { expression, arguments: args } = statement.expression;
    const [base, ...modules] = args;
    return expression.getText() === "include" && base?.getText() === receiver ? modules : [];
  });
}

function linkedModule(module: ts.Expression, link: Link): Linked | undefined {
  const name = ts.isPropertyAccessExpression(module) ? module.name : module;
  if (!ts.isIdentifier(name)) return undefined;
  if (isImported(name)) return link(name);
  return { sourceFile: module.getSourceFile(), name: name.text };
}

function hooksOf(module: Linked): Hook[] {
  const hooks: Hook[] = [];
  for (const statement of declarationsOf(module)) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const { name, initializer } of statement.declarationList.declarations) {
      if (name.getText() !== module.name || !initializer) continue;
      const literal =
        ts.isCallExpression(initializer) &&
        /^(defineModule|extend)$/.test(initializer.expression.getText())
          ? initializer.arguments[0]
          : initializer;
      if (!literal || !ts.isObjectLiteralExpression(literal)) continue;
      for (const property of literal.properties) {
        if ((property as Partial<ts.PropertyAssignment>).name?.getText() !== "[included]") continue;
        const hook = ts.isPropertyAssignment(property) ? property.initializer : property;
        const { parameters, body } = hook as ts.MethodDeclaration;
        hooks.push({ body, receiver: parameters?.[0]?.name.getText() ?? "" });
      }
    }
  }
  for (const statement of module.sourceFile.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression))
      continue;
    const { expression: callee, arguments: args } = statement.expression;
    if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== "included") continue;
    const concern = ts.isCallExpression(callee.expression)
      ? callee.expression.arguments[0]
      : callee.expression;
    if (concern?.getText() !== module.name) continue;
    const { body } = (args.at(-1) ?? {}) as Partial<ts.FunctionExpression>;
    hooks.push({ body, receiver: "this" });
  }
  return hooks;
}

function qualifiedType(type: ts.TypeNode, fileName: string): string {
  const sourceFile = type.getSourceFile();
  let text = type.getText();
  if (sourceFile.fileName === fileName) return text;
  const imports = new Map<string, readonly [specifier: string, name: string]>();
  for (const { moduleSpecifier, importClause } of sourceFile.statements.filter(
    ts.isImportDeclaration,
  )) {
    const named = importClause?.namedBindings;
    for (const el of named && ts.isNamedImports(named) ? named.elements : []) {
      const specifier = moduleSpecifier.getText().slice(1, -1);
      imports.set(el.name.text, [specifier, (el.propertyName ?? el.name).text]);
    }
  }
  for (const name of namesIn(nodesIn(type)).reverse()) {
    const [declared] = declarationsOf({ sourceFile, name: name.text });
    if (!declared && !isImported(name)) continue;
    const { modifiers } = (declared ?? {}) as Partial<ts.ClassDeclaration>;
    const isExported = modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    const own = isExported ? ([sourceFile.fileName, name.text] as const) : undefined;
    const [from, exported] = imports.get(name.text) ?? own ?? [];
    if (!from) return "unknown";
    const file = File.expandPath(from, File.dirname(sourceFile.fileName));
    const specifier = /^[./]/.test(from) ? computeRelativeImport(fileName, file) : from;
    const at = name.getStart() - type.getStart();
    const qualified = `import(${JSON.stringify(specifier)}).${exported}`;
    text = text.slice(0, at) + qualified + text.slice(at + name.text.length);
  }
  return text;
}

/** @noRailsEquivalent PERMANENT */
export function readIncludedCalls(cls: ts.ClassDeclaration, link: Link): RuntimeCall[] {
  const calls: RuntimeCall[] = [];
  const { fileName, statements } = cls.getSourceFile();
  const seen = new Set<string>();
  const include = (module: ts.Expression): void => {
    const linked = linkedModule(module, link);
    if (!linked) return;
    const id = `${linked.sourceFile.fileName}#${linked.name}`;
    if (seen.has(id)) return;
    seen.add(id);
    for (const { body, receiver } of hooksOf(linked)) {
      const statements = body?.statements ?? [];
      const modules = includedModules(statements, receiver);
      for (const [i, statement] of statements.entries()) {
        modules[i].forEach(include);
        const call = readCall(statement, receiver, (type) => qualifiedType(type, fileName));
        if (call) calls.push(call);
      }
    }
  };
  for (const member of cls.members) {
    if (!ts.isClassStaticBlockDeclaration(member)) continue;
    includedModules(member.body.statements, "this").flat().forEach(include);
  }
  includedModules(statements, lastName(cls) ?? "")
    .flat()
    .forEach(include);
  return calls;
}
