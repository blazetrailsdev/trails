import * as ts from "typescript-5";
import type { ItemResult } from "./app-compare.js";
import { propertyName, unwrap } from "./controllers.js";
import { snakeToCamel } from "./conventions.js";

export interface RakeTask {
  name: string | null;
  line: number;
  source: string;
  spaces: (string | null)[];
  task: string | null;
  multi: boolean;
  block: boolean;
  desc: string | false | null;
  args: (string | null)[];
  prerequisites: (string | null)[];
  order_only: (string | null)[];
}

const DEFINES = /^(task|multitask|defineTask)$/;

const spelled = (task: string): string => snakeToCamel(task.replaceAll("-", "_")).toLowerCase();

export function tsTasks(sf: ts.SourceFile): string[] {
  const found: string[] = [];
  const literal = (node: ts.Expression | undefined): string | null => {
    const value = node && unwrap(node);
    if (value && ts.isStringLiteralLike(value)) return value.text.replace(/^:/, "");
    if (!value || !ts.isObjectLiteralExpression(value) || !value.properties[0]) return null;
    return propertyName(value.properties[0]);
  };
  const visit = (node: ts.Node, spaces: readonly (string | null)[]): void => {
    let within = spaces;
    if (ts.isCallExpression(node)) {
      const { expression: callee, arguments: args } = node;
      const called = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
      const name = ts.isIdentifier(called) ? called.text : "";
      if (name === "namespace") within = [...spaces, literal(args[0])];
      const path = [...spaces, literal(args[0])];
      if (DEFINES.test(name) && !path.includes(null)) found.push(path.join(":"));
    }
    ts.forEachChild(node, (child) => visit(child, within));
  };
  visit(sf, []);
  return found;
}

export function taskItems(tasks: readonly RakeTask[], port: readonly string[]): ItemResult[] {
  const ported = new Set(port.map(spelled));
  const isFirst = ({ name }: RakeTask, i: number): boolean =>
    name === null || tasks.findIndex((other) => other.name === name) === i;
  return tasks.filter(isFirst).map(({ name, line, source }) => {
    const item = { name: name ?? source, line, kind: "task" } as const;
    if (name === null) {
      return { ...item, status: "unresolved", detail: "its name is not a literal" };
    }
    return { ...item, status: ported.has(spelled(name)) ? "matched" : "missing" };
  });
}
