import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Application } from "../../lib/application.js";
import "../../lib/trailties/active-record.js";
import "../../lib/test-unit/trailtie.js";
import { copyRoutes } from "./generators-test-helper.js";
import { TestCase } from "../../lib/generators/test-case.js";

class CompiledViewsApp extends Application {}
class ScaffoldGeneratorCompiledViewsTest extends TestCase {}
ScaffoldGeneratorCompiledViewsTest.destination(Dir.mktmpdir());
registerSpecType(/^ScaffoldGeneratorCompiledViewsTest$/, ScaffoldGeneratorCompiledViewsTest);
let t: TestCase;

beforeAll(async () => {
  await CompiledViewsApp.instance().loadGenerators();
  const { ScaffoldGenerator } =
    await import("../../lib/generators/trails/scaffold/scaffold-generator.js");
  ScaffoldGeneratorCompiledViewsTest.tests(ScaffoldGenerator);
});

beforeEach(async (context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
  await copyRoutes.call(t);
  Dir.mkdir(File.join(t.destinationRoot, ".trails"));
  Dir.mkdir(File.join(t.destinationRoot, ".trails/views"));
});

describe("ScaffoldGeneratorCompiledViewsTest", () => {
  it("compiles the scaffold views into .trails/views", async () => {
    await t.runGenerator(["post", "title:string"]);
    for (const view of ["index", "edit", "show", "new", "_form", "_post"]) {
      await t.assertFile(`.trails/views/posts/${view}.html.tse.js`);
    }
  });

  it("removes the compiled scaffold views on revoke", async () => {
    await t.runGenerator(["post", "title:string"]);
    await t.assertFile(".trails/views/posts/index.html.tse.js");
    await t.runGenerator(["post"], { behavior: "revoke" });
    t.assertNoFile(".trails/views/posts/index.html.tse.js");
  });

  it("uses each attribute's field type in the form", async () => {
    await t.runGenerator(["trail", "difficulty:integer", "length_miles:decimal", "open:boolean"]);
    await t.assertFile("app/views/trails/_form.html.tse", (content) => {
      expect(content).toMatch('form.numberField("difficulty")');
      expect(content).toMatch('form.textField("length_miles")');
      expect(content).toMatch('form.checkbox("open")');
    });
  });

  it("names the partial's record in camelCase", async () => {
    await t.runGenerator(["product_line", "title:string"]);
    await t.assertFile("app/views/product-lines/_product_line.html.tse", (content) => {
      expect(content).toMatch("<%= domId(productLine) %>");
      expect(content).toMatch("<%= productLine.title %>");
      expect(content).not.toMatch("product_line");
    });
  });
});
