import type { TestCaseInfo } from "./types.js";

export type StubbedTest = Pick<TestCaseInfo, "ancestors" | "description">;

function escapeTsString(str: string): string {
  return JSON.stringify(str).slice(1, -1);
}

interface DescribeNode {
  name: string;
  children: Map<string, DescribeNode>;
  tests: string[];
}

function buildDescribeTree(testCases: readonly StubbedTest[]): DescribeNode {
  const root: DescribeNode = { name: "", children: new Map(), tests: [] };

  for (const tc of testCases) {
    let node = root;
    for (const ancestor of tc.ancestors) {
      if (!node.children.has(ancestor)) {
        node.children.set(ancestor, { name: ancestor, children: new Map(), tests: [] });
      }
      node = node.children.get(ancestor)!;
    }
    node.tests.push(tc.description);
  }

  return root;
}

function renderDescribeTree(
  node: DescribeNode,
  indent: number,
  skipReason: string | null,
): string[] {
  const lines: string[] = [];
  const pad = "  ".repeat(indent);

  for (const [, child] of node.children) {
    lines.push(`${pad}describe("${escapeTsString(child.name)}", () => {`);

    for (const childLine of renderDescribeTree(child, indent + 1, skipReason)) {
      lines.push(childLine);
    }

    lines.push(`${pad}});`);
    lines.push("");
  }

  for (const testDesc of node.tests) {
    if (skipReason === null) {
      lines.push(`${pad}it.skip("${escapeTsString(testDesc)}", () => {});`);
    } else {
      lines.push(`${pad}it.skip("${escapeTsString(testDesc)}", () => {`);
      lines.push(`${pad}  // PERMANENT-SKIP: ${skipReason}`);
      lines.push(`${pad}});`);
    }
  }

  return lines;
}

export function generateStubContent(
  testCases: readonly StubbedTest[],
  skipReason: string | null = null,
): string {
  const tree = buildDescribeTree(testCases);
  const lines: string[] = [];

  const needsDescribe = tree.children.size > 0;
  lines.push(
    needsDescribe ? `import { describe, it } from "vitest";` : `import { it } from "vitest";`,
  );
  lines.push("");
  lines.push(...renderDescribeTree(tree, 0, skipReason));

  while (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  lines.push("");

  return lines.join("\n");
}
