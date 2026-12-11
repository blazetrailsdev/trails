import { beforeAll, beforeEach, describe, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { ViewsGenerator } from "../../lib/generators/devise/views-generator.js";

class ViewsGeneratorTest extends TestCase {}
ViewsGeneratorTest.tests(ViewsGenerator);
ViewsGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^ViewsGeneratorTest$/, ViewsGeneratorTest);
let t: TestCase;

beforeAll(async () => {
  await loadIseqEval(
    File.expandPath("../../lib/generators/devise/views-generator.ts", import.meta.dirname),
  );
});

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
});

describe("ViewsGeneratorTest", () => {
  it("Assert all views are properly created with no params", async () => {
    await t.runGenerator();
    await assertFiles();
    await assertSharedLinks();
    await assertErrorMessages();
  });

  it("Assert all views are properly created with scope param", async () => {
    await t.runGenerator(["users"]);
    await assertFiles("users");
    await assertSharedLinks("users");
    await assertErrorMessages("users");

    await t.runGenerator(["admins"]);
    await assertFiles("admins");
    await assertSharedLinks("admins");
    await assertErrorMessages("admins");
  });

  it("Assert views with simple form", async () => {
    await t.runGenerator(["-b", "simple-form-for"]);
    await assertFiles();
    await t.assertFile("app/views/devise/confirmations/new.html.tse", /simpleFormFor/);

    await t.runGenerator(["users", "-b", "simple-form-for"]);
    await assertFiles("users");
    await t.assertFile("app/views/users/confirmations/new.html.tse", /simpleFormFor/);
  });

  it("Assert views with markerb", async () => {
    await t.runGenerator(["--markerb"]);
    await assertFiles(null, { mailTemplateEngine: "markerb" });
  });

  it("Assert only views within specified directories", async () => {
    await t.runGenerator(["-v", "sessions", "registrations"]);
    await t.assertFile("app/views/devise/sessions/new.html.tse");
    await t.assertFile("app/views/devise/registrations/new.html.tse");
    await t.assertFile("app/views/devise/registrations/edit.html.tse");
    t.assertNoFile("app/views/devise/confirmations/new.html.tse");
    t.assertNoFile("app/views/devise/mailer/confirmation-instructions.html.tse");
  });

  it("Assert mailer specific directory with simple form", async () => {
    await t.runGenerator(["-v", "mailer", "-b", "simple-form-for"]);
    await t.assertFile("app/views/devise/mailer/confirmation-instructions.html.tse");
    await t.assertFile("app/views/devise/mailer/reset-password-instructions.html.tse");
    await t.assertFile("app/views/devise/mailer/unlock-instructions.html.tse");
  });

  it("Assert specified directories with scope", async () => {
    await t.runGenerator(["users", "-v", "sessions"]);
    await t.assertFile("app/views/users/sessions/new.html.tse");
    t.assertNoFile("app/views/users/confirmations/new.html.tse");
  });

  it("Assert specified directories with simple form", async () => {
    await t.runGenerator(["-v", "registrations", "-b", "simple-form-for"]);
    await t.assertFile("app/views/devise/registrations/new.html.tse", /simpleFormFor/);
    t.assertNoFile("app/views/devise/confirmations/new.html.tse");
  });

  it("Assert specified directories with markerb", async () => {
    await t.runGenerator(["--markerb", "-v", "passwords", "mailer"]);
    await t.assertFile("app/views/devise/passwords/new.html.tse");
    t.assertNoFile("app/views/devise/confirmations/new.html.tse");
    await t.assertFile("app/views/devise/mailer/reset-password-instructions.markerb");
  });
});

async function assertFiles(
  scope: string | null = null,
  options: { mailTemplateEngine?: string } = {},
): Promise<void> {
  if (scope == null) scope = "devise";
  const mailTemplateEngine = options.mailTemplateEngine ?? "html.tse";

  await t.assertFile(`app/views/${scope}/confirmations/new.html.tse`);
  await t.assertFile(`app/views/${scope}/mailer/confirmation-instructions.${mailTemplateEngine}`);
  await t.assertFile(`app/views/${scope}/mailer/reset-password-instructions.${mailTemplateEngine}`);
  await t.assertFile(`app/views/${scope}/mailer/unlock-instructions.${mailTemplateEngine}`);
  await t.assertFile(`app/views/${scope}/passwords/edit.html.tse`);
  await t.assertFile(`app/views/${scope}/passwords/new.html.tse`);
  await t.assertFile(`app/views/${scope}/registrations/new.html.tse`);
  await t.assertFile(`app/views/${scope}/registrations/edit.html.tse`);
  await t.assertFile(`app/views/${scope}/sessions/new.html.tse`);
  await t.assertFile(`app/views/${scope}/shared/_links.html.tse`);
  await t.assertFile(`app/views/${scope}/shared/_error_messages.html.tse`);
  await t.assertFile(`app/views/${scope}/unlocks/new.html.tse`);
}

async function assertSharedLinks(scope: string | null = null): Promise<void> {
  if (scope == null) scope = "devise";
  const link = new RegExp(`<%= await render\\("${scope}/shared/links"\\) %>`);

  await t.assertFile(`app/views/${scope}/passwords/edit.html.tse`, link);
  await t.assertFile(`app/views/${scope}/passwords/new.html.tse`, link);
  await t.assertFile(`app/views/${scope}/confirmations/new.html.tse`, link);
  await t.assertFile(`app/views/${scope}/registrations/new.html.tse`, link);
  await t.assertFile(`app/views/${scope}/sessions/new.html.tse`, link);
  await t.assertFile(`app/views/${scope}/unlocks/new.html.tse`, link);
}

async function assertErrorMessages(scope: string | null = null): Promise<void> {
  if (scope == null) scope = "devise";
  const link = new RegExp(
    `<%= await render\\("${scope}/shared/error_messages", \\{ resource: resource\\(\\) \\}\\) %>`,
  );

  await t.assertFile(`app/views/${scope}/passwords/edit.html.tse`, link);
  await t.assertFile(`app/views/${scope}/passwords/new.html.tse`, link);
  await t.assertFile(`app/views/${scope}/confirmations/new.html.tse`, link);
  await t.assertFile(`app/views/${scope}/registrations/new.html.tse`, link);
  await t.assertFile(`app/views/${scope}/registrations/edit.html.tse`, link);
  await t.assertFile(`app/views/${scope}/unlocks/new.html.tse`, link);
}
