import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir, File } from "@blazetrails/ruby-compat";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { beforeEach, describe, expect, it } from "vitest";
import "./test-helper.js";
import { JbuilderGenerator } from "../lib/generators/trails/jbuilder-generator.js";

class JbuilderGeneratorLocalsTest extends TestCase {}
JbuilderGeneratorLocalsTest.tests(JbuilderGenerator);
JbuilderGeneratorLocalsTest.destination(Dir.mktmpdir());
registerSpecType(/^JbuilderGeneratorLocalsTest$/, JbuilderGeneratorLocalsTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
});

describe("JbuilderGeneratorLocalsTest", () => {
  it("names a two-word model's local in camelCase", async () => {
    await t.runGenerator(["product_line", "title"]);
    await t.assertFile("app/views/product_lines/_product_line.json.jbuilder", (content) => {
      expect(content).toMatch('json.extractBang(productLine, "id", "title"');
      expect(content).toMatch("this.productLineUrl(productLine, ");
    });
    await t.assertFile("app/views/product_lines/index.json.jbuilder", (content) => {
      expect(content).toMatch('as: "productLine" }');
    });
    await t.assertFile("app/views/product_lines/show.json.jbuilder", (content) => {
      expect(content).toMatch("{ productLine: this.productLine }");
    });
  });
});
