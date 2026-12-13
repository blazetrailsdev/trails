import { afterEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { setEngineRoot } from "../../../../lib/app-path.js";
import { Generators } from "../../../../lib/generators.js";
import { ScaffoldGenerator } from "../../../../lib/generators/test-unit/scaffold/scaffold-generator.js";

const previous = Generators.namespace;

async function generate(...args: string[]): Promise<string> {
  const root = Dir.mktmpdir();
  File.write(File.join(root, "tsconfig.json"), "{}");
  await ScaffoldGenerator.start(args, { destinationRoot: root });
  return root;
}

describe("TestUnit::Generators::ScaffoldGenerator", () => {
  afterEach(() => {
    setEngineRoot(undefined);
    Generators.namespace = previous;
  });

  it("names the fixture after the engine namespace and includes the engine's url helpers inside a mountable engine", async () => {
    Generators.namespace = { name: "Bukkits" };
    setEngineRoot(Dir.mktmpdir());
    const out = await generate("product_line");
    const test = File.read(
      File.join(out, "test/controllers/bukkits/product-lines-controller.test.ts"),
    );
    expect(test).toMatch(
      /^export namespace Bukkits \{\n {2}export class ProductLinesControllerTest extends IntegrationTest/m,
    );
    expect(test).toContain(
      'import { ProductLine } from "../../../app/models/bukkits/product-line.js";',
    );
    expect(test).toContain(
      'constSet(constGet(Object, "Bukkits") as object, "ProductLinesControllerTest", this);',
    );
    expect(test).toContain('include(this, (constGet(Object, "Bukkits::Engine") as');
    expect(test).toContain('await this.bukkits_product_lines("one")');
    expect(test).toMatch(/^ {2}describe\("Bukkits::ProductLinesControllerTest"/m);
    expect(test).toMatch(/^\}\n$/m);
  });

  it("wraps the api and system tests in the engine's namespace", async () => {
    Generators.namespace = { name: "Bukkits" };
    setEngineRoot(Dir.mktmpdir());
    const api = await generate("product_line", "--api");
    expect(
      File.read(File.join(api, "test/controllers/bukkits/product-lines-controller.test.ts")),
    ).toMatch(/^export namespace Bukkits \{\n {2}export class ProductLinesControllerTest/m);

    const out = await generate("product_line", "--system-tests=true");
    const test = File.read(File.join(out, "test/system/bukkits/product-lines.test.ts"));
    expect(test).toMatch(/^export namespace Bukkits \{\n {2}export class ProductLinesTest/m);
    expect(test).toContain('from "../../application-system-test-case.ts";');
    expect(test).toMatch(/^ {2}describe\("Bukkits::ProductLinesTest"/m);
  });

  it("names the fixture after the table outside an engine", async () => {
    const out = await generate("product_line");
    const test = File.read(File.join(out, "test/controllers/product-lines-controller.test.ts"));
    expect(test).toContain('await this.product_lines("one")');
    expect(test).not.toContain("urlHelpers");
  });
});
