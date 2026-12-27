import { describe, expect, it } from "vitest";
import { capitalize, Dir, File, getFs, RuntimeError } from "@blazetrails/ruby-compat";

import { DocumentFragment } from "../../lib/html5/document-fragment.js";
import { Document } from "../../lib/html5/document.js";
import type { Node as Html5Node } from "../../lib/html5/node.js";
import { HTML5 } from "../../lib/index.js";
import type { DTD } from "../../lib/xml/dtd.js";
import type { NodeSet } from "../../lib/xml/node-set.js";
import { Node } from "../../lib/xml/node.js";

interface Attribute {
  type: "attribute";
  ns: string | null;
  name: string;
  value: string;
}

interface TreeNode {
  type: "document" | "fragment" | "element" | "text" | "comment" | "doctype" | "template";
  contents?: string;
  name?: string;
  publicId?: string | null;
  systemId?: string | null;
  ns?: string | null;
  tag?: string;
  attributes?: Attribute[];
  children?: TreeNode[];
}

interface TreeTest {
  script: "both" | "on" | "off";
  data: string;
  errors: string[];
  newErrors: string[];
  context?: string[];
  raw: string[];
  document: TreeNode;
}

class TestHtml5TreeConstructionBase {
  constructor(
    private readonly test: TreeTest,
    private readonly testScriptOn: boolean,
    private readonly testContextNode: boolean,
  ) {}

  assertEqualOrNil(exp: string | null, act: string | null): void {
    if (exp === null) {
      expect(act).toBeNull();
    } else {
      expect(act).toBe(exp);
    }
  }

  compareNodes(node: TreeNode, ngNode: Node): void {
    switch (ngNode.type) {
      case Node.ELEMENT_NODE: {
        expect(node.type).toBe("element");
        if (node.ns != null) {
          expect(ngNode.namespace).not.toBeNull();
          expect(ngNode.namespace!.prefix).toBe(node.ns);
        }
        expect(ngNode.name).toBe(node.tag);
        const attributes = ngNode.attributes;
        expect(Object.keys(attributes).length).toBe(node.attributes!.length);
        for (const attr of node.attributes!) {
          const value =
            attr.ns !== null ? ngNode.get(`${attr.ns}:${attr.name}`) : attributes[attr.name].value;
          expect(value, `expected ${attr.name} to equal ${value}`).toBe(attr.value);
        }
        expect(
          ngNode.children.length,
          [
            `Element <${node.tag}> has wrong number of children ${ngNode.children.map((c) => c.name)}`,
            `   Input: ${this.test.data}`,
            `Expected: ${this.test.raw.join("\n          ")}`,
            `  Parsed: ${ngNode.toHtml()}`,
          ].join("\n"),
        ).toBe(node.children!.length);
        break;
      }
      case Node.TEXT_NODE:
      case Node.CDATA_SECTION_NODE:
        expect(node.type).toBe("text");
        expect(ngNode.content).toBe(node.contents);
        break;
      case Node.COMMENT_NODE:
        expect(node.type).toBe("comment");
        expect(ngNode.content).toBe(node.contents);
        break;
      case Node.HTML_DOCUMENT_NODE:
        expect(node.type).toBe("document");
        expect(ngNode.children.length).toBe(node.children!.length);
        break;
      case Node.DOCUMENT_FRAG_NODE:
        expect(node.type).toBe("fragment");
        expect(
          ngNode.children.length,
          `Fragment node has wrong number of children ${ngNode.children.map((c) => c.name)} in ${this.test.data}`,
        ).toBe(node.children!.length);
        break;
      case Node.DTD_NODE:
        expect(node.type).toBe("doctype");
        expect(ngNode.name).toBe(node.name);
        this.assertEqualOrNil(node.publicId!, (ngNode as unknown as DTD).externalId);
        this.assertEqualOrNil(node.systemId!, (ngNode as unknown as DTD).systemId);
        break;
      default:
        expect.fail(`Unknown node type ${ngNode.type} (expected ${node.type})`);
    }
  }

  runTest(): void {
    const options = {
      maxErrors: -1,
      parseNoscriptContentAsText: this.testScriptOn,
    };

    let doc: Document | DocumentFragment;
    if (this.test.context) {
      if (this.testContextNode) {
        let contextNode: Html5Node;
        if (this.test.context.length > 1) {
          doc = Document.parse("<!DOCTYPE html><math></math><svg></svg>", null, null, options);
          const foreignEl = doc.atCss(this.test.context[0])!;
          const contextNodeName = this.test.context.at(-1)!;
          contextNode = (
            foreignEl.addChild(`<${contextNodeName}></${contextNodeName}>`) as NodeSet
          ).first() as Html5Node;
        } else {
          doc = new Document();
          contextNode = doc.createElement(this.test.context[0]) as Html5Node;
        }
        doc = new DocumentFragment(doc, this.test.data, contextNode, options);
      } else {
        const ctx = this.test.context.join(":");
        doc = new Document();
        doc = new DocumentFragment(doc, this.test.data, ctx, options);
      }
    } else {
      doc = HTML5.parse(this.test.data, null, null, options);
    }
    const expNodes: TreeNode[] = [this.test.document];
    const actNodes: Node[] = [doc];
    const children = [0];
    this.compareNodes(expNodes[0], doc);
    while (children.length > 0) {
      const childIndex = children.at(-1)!;
      const exp = expNodes.at(-1)!;
      const act = actNodes.at(-1)!;
      if (childIndex === exp.children!.length) {
        expNodes.pop();
        actNodes.pop();
        children.pop();
        continue;
      }
      const expChild = exp.children![childIndex];
      const actChild = act.children.toA()[childIndex];
      this.compareNodes(expChild, actChild);
      children[children.length - 1] = childIndex + 1;
      if (!("children" in expChild)) continue;

      expNodes.push(expChild);
      actNodes.push(actChild);
      children.push(0);
    }

    const errpayload = doc.errors.map((err) => err.toString()).join("\n");
    expect(
      doc.errors.length,
      `Expected ${this.test.errors.length} errors for ${this.test.data}, found:\n${errpayload}`,
    ).toBe(this.test.errors.length);

    const errors = doc.errors
      .map((err) => ({ line: err.line, column: err.column, code: err.str1 }))
      .filter((err) => err.code !== "generic-parser");
    const errorRegex = /^\((?<line>\d+):(?<column>\d+)(?:-\d+:\d+)?\) (?<code>.*)$/m;
    for (const err of this.test.newErrors) {
      expect(err, `New error format does not match: ${err}`).toMatch(errorRegex);
      const m = errorRegex.exec(err)!.groups!;
      const line = parseInt(m.line, 10);
      const column = parseInt(m.column, 10);
      const code = m.code;
      const idx = errors.findIndex(
        (e) => e.line === line && e.code === code && e.column! <= column,
      );
      expect(idx, `Expected to find error ${code} at ${line}:${column} in ${this.test.data}`).toBe(
        0,
      );
      errors.splice(idx, 1);
    }
  }
}

class BadHtml5libFormat extends RuntimeError {}

class Html5libTestCaseParser {
  static parseTest(testData: string): TreeTest {
    const treeTest = { script: "both" } as TreeTest;
    const match = /(?:^#errors\n|\n#errors\n)/m.exec(testData);
    if (match === null) throw new BadHtml5libFormat(`Expected #errors in\n${testData}`);

    const skipAmount = match[0].length;
    treeTest.data = testData.slice(0, match.index);

    const lines = testData
      .slice(match.index + skipAmount)
      .replace(/\n+$/, "")
      .split("\n");
    let index = lines.findIndex(
      (line) =>
        line === "#document-fragment" ||
        line === "#document" ||
        line === "#script-off" ||
        line === "#script-on" ||
        line === "#new-errors",
    );
    if (index === -1) throw new BadHtml5libFormat("Expected #document");

    treeTest.errors = lines.slice(0, index);
    treeTest.newErrors = [];
    if (lines[index] === "#new-errors") {
      index += 1;
      while (
        !["#document-fragment", "#document", "#script-off", "#script-on"].includes(lines[index])
      ) {
        treeTest.newErrors.push(lines[index]);
        index += 1;
      }
    }

    if (lines[index] === "#document-fragment") {
      treeTest.context = lines[index + 1].split(/ (.*)/, 2);
      index += 2;
    }
    if (testData.includes("#document-fragment") && treeTest.context === undefined) {
      throw new BadHtml5libFormat(`failed to find fragment: ${index}: ${lines[index]}`);
    }

    const script = /#script-(on|off)/.exec(lines[index]);
    if (script !== null) {
      treeTest.script = script[1] as "on" | "off";
      index += 1;
    }

    if (lines[index] !== "#document") {
      throw new BadHtml5libFormat(`Expected #document, got ${lines[index]}`);
    }

    index += 1;

    const document: TreeNode = {
      type: treeTest.context ? "fragment" : "document",
      children: [],
    };
    const openNodes = [document];
    treeTest.raw = [];
    while (index < lines.length) {
      let m = /^\| ( *)([^ ].*$)/s.exec(lines[index]);
      if (m === null) throw new BadHtml5libFormat(`Expected '| ' but got ${lines[index]}`);

      treeTest.raw.push(lines[index]);

      let depth = m[1].length;
      if (depth % 2 === 1) {
        throw new BadHtml5libFormat("Invalid nesting depth");
      } else {
        depth /= 2;
      }
      if (depth >= openNodes.length) throw new BadHtml5libFormat("Too deep");

      let node: TreeNode | Attribute;
      let nodeText = m[2];
      if (nodeText[0] === '"') {
        if (nodeText === '"' || nodeText.at(-1) !== '"') {
          do {
            index += 1;
            nodeText += "\n" + lines[index];
          } while (nodeText.at(-1) !== '"');
        }
        node = { type: "text", contents: nodeText.slice(1, -1) };
      } else if ((m = /^<!DOCTYPE ([^ >]*)(?: "([^"]*)" "(.*)")?>$/s.exec(nodeText))) {
        node = {
          type: "doctype",
          name: m[1],
          publicId: m[2] === undefined || m[2] === "" ? null : m[2],
          systemId: m[3] === undefined || m[3] === "" ? null : m[3],
        };
      } else if (nodeText.startsWith("<!-- ")) {
        while (!lines[index].endsWith(" -->")) {
          index += 1;
          nodeText += "\n" + lines[index];
        }
        node = { type: "comment", contents: nodeText.slice(5, -4) };
      } else if ((m = /^<(svg |math )?(.+)>$/s.exec(nodeText))) {
        node = {
          type: "element",
          ns: m[1] === undefined ? null : m[1].trimEnd(),
          tag: m[2],
          attributes: [],
          children: [],
        };
      } else if ((m = /^([^ ]+ )?([^=]+)="(.*)"$/s.exec(nodeText))) {
        node = {
          type: "attribute",
          ns: m[1] === undefined ? null : m[1].trimEnd(),
          name: m[2],
          value: m[3],
        };
      } else if (nodeText === "content") {
        node = { type: "template" };
      } else {
        throw new BadHtml5libFormat(`Unexpected node_text: ${nodeText}`);
      }

      const open = openNodes.at(-1)!;
      if (node.type === "attribute") {
        if (depth !== openNodes.length - 1) {
          throw new BadHtml5libFormat(`depth ${depth} != ${openNodes.length}`);
        }
        if (open.type !== "element") {
          throw new BadHtml5libFormat(`type :${open.type} != :element`);
        }
        if (open.children!.length > 0) throw new BadHtml5libFormat("element has children");

        open.attributes!.push(node);
      } else if (node.type === "template") {
        if (depth !== openNodes.length - 1) {
          throw new BadHtml5libFormat(`depth ${depth} != ${openNodes.length}`);
        }
        if (open.type !== "element") {
          throw new BadHtml5libFormat(`type :${open.type} != :element`);
        }
        if (open.tag !== "template") throw new BadHtml5libFormat(`tag :${open.tag} != template`);
        if (open.children!.length > 0) {
          throw new BadHtml5libFormat("template has children before the 'content'");
        }

        openNodes.push(open);
      } else {
        openNodes[depth].children!.push(node);
        openNodes.splice(depth + 1);
        if (node.type === "element") {
          openNodes.push(node);
        }
      }
      index += 1;
    }
    treeTest.document = document;
    return treeTest;
  }

  private static testMethods(tests: TreeTest[]): [string, TestHtml5TreeConstructionBase][] {
    const methods: [string, TestHtml5TreeConstructionBase][] = [];
    for (const [index, treeTest] of tests.entries()) {
      const define = (name: string, testScriptOn: boolean, testContextNode: boolean) =>
        methods.push([
          name,
          new TestHtml5TreeConstructionBase(treeTest, testScriptOn, testContextNode),
        ]);
      if (treeTest.script === "both" || treeTest.script === "off") {
        define(`${index}  script off`, false, false);
      }
      if (treeTest.script === "both" || treeTest.script === "on") {
        define(`${index}  script on`, true, false);
      }
      if (treeTest.context) {
        if (treeTest.script === "both" || treeTest.script === "off") {
          define(`${index}  script off  with node`, false, true);
        }
        if (treeTest.script === "both" || treeTest.script === "on") {
          define(`${index}  script on  with node`, true, true);
        }
      }
    }
    return methods;
  }

  static async generateTests(): Promise<void> {
    const tcPath =
      "vendor/html5lib-tests/c67f90eacac14e022b1f2c2e5ac559879581e9ff/tree-construction";
    const paths = await Dir.globAsync(File.join(tcPath, "*.dat"));
    if (paths.length === 0) throw new Error("run `pnpm vendor:fetch --source html5lib-tests`");
    for (const path of paths) {
      const testName =
        "TestHtml5TreeConstruction" +
        File.basename(path, ".dat")
          .split(/[_-]/)
          .map((s) => capitalize(s, []))
          .join("");
      const tests: TreeTest[] = [];
      for (let testData of (await getFs().readFile(path, "utf8")).split("\n\n#data\n")) {
        if (testData.startsWith("#data\n")) {
          testData = testData.slice(6);
        }
        try {
          tests.push(this.parseTest(testData));
        } catch (e) {
          if (!(e instanceof BadHtml5libFormat)) throw e;
          console.warn(`WARNING: ${path} is an invalid format: ${e.message}`);
        }
      }

      describe(testName, () => {
        for (const [name, treeTest] of this.testMethods(tests)) {
          it(name, () => treeTest.runTest());
        }
      });
    }
  }
}

await Html5libTestCaseParser.generateTests();
