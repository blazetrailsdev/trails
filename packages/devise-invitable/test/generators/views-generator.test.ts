import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { beforeAll, beforeEach, describe, it } from "vitest";
import { ViewsGenerator } from "../../lib/generators/devise-invitable/views-generator.js";

class ViewsGeneratorTest extends TestCase {}
ViewsGeneratorTest.tests(ViewsGenerator);
ViewsGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^ViewsGeneratorTest$/, ViewsGeneratorTest);

describe("ViewsGeneratorTest", () => {
  let t: TestCase;
  let mailerPath: string;
  let invitationsPath: string;

  beforeAll(async () => {
    await loadIseqEval(
      File.expandPath(
        "../../lib/generators/devise-invitable/views-generator.ts",
        import.meta.dirname,
      ),
    );
  });

  beforeEach((context) => {
    t = context.testCase as TestCase;
    t.prepareDestination();
  });

  it("views get copied", async () => {
    await t.runGenerator();

    await t.assertDirectory((mailerPath = "app/views/devise/mailer"));
    await t.assertDirectory((invitationsPath = "app/views/devise/invitations"));
    await assertFiles();
  });

  it("views can be scoped", async () => {
    await t.runGenerator(["octopussies"]);

    await t.assertDirectory((mailerPath = "app/views/octopussies/mailer"));
    await t.assertDirectory((invitationsPath = "app/views/octopussies/invitations"));
    await assertFiles();
  });

  async function assertFiles(): Promise<void> {
    const views = {
      [invitationsPath]: ["edit.html.tse", "new.html.tse"],
      [mailerPath]: ["invitation-instructions.html.tse"],
    };

    for (const [path, files] of Object.entries(views)) {
      for (const file of files) {
        await t.assertFile(File.join(path, file));
      }
    }
  }
});
