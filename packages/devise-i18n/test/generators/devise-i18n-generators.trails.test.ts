import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Trails } from "@blazetrails/trailties";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { LocaleGenerator } from "../../lib/generators/devise/i18n/locale-generator.js";
import { ViewsGenerator } from "../../lib/generators/devise/i18n/views-generator.js";

class LocaleGeneratorTest extends TestCase {}
LocaleGeneratorTest.tests(LocaleGenerator);
LocaleGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^LocaleGeneratorTest$/, LocaleGeneratorTest);

class ViewsGeneratorTest extends TestCase {}
ViewsGeneratorTest.tests(ViewsGenerator);
ViewsGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^ViewsGeneratorTest$/, ViewsGeneratorTest);

const APP_VIEWS = File.expandPath("../../app/views/devise", import.meta.dirname);
const VIEWS = Dir.glob(File.join(APP_VIEWS, "**/*.html.tse")).map((path) =>
  path.slice(APP_VIEWS.length + 1),
);

let t: TestCase;

beforeAll(async () => {
  await loadIseqEval(
    File.expandPath("../../lib/generators/devise/i18n/views-generator.ts", import.meta.dirname),
  );
});

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
});

function generated(): string[] {
  return Dir.glob(File.join(t.destinationRoot, "app/views/**/*.html.tse"))
    .map((path) => path.slice(File.join(t.destinationRoot, "app/views/").length))
    .sort();
}

const under = (directory: string, views: string[]) => views.map((v) => `${directory}/${v}`).sort();
const from = (...directories: string[]) =>
  VIEWS.filter((view) => directories.includes(view.split("/")[0]));

describe("LocaleGeneratorTest", () => {
  beforeEach(() => {
    vi.spyOn(Trails, "root").mockReturnValue(new Pathname(t.destinationRoot));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("copies the locale module to the application", async () => {
    FileUtils.mkdirP(File.join(t.destinationRoot, "config"));
    await t.runGenerator(["pt-BR"]);

    const copied = File.join(t.destinationRoot, "config/locales/devise.views.pt-BR.ts");
    expect(File.read(copied)).toEqual(
      File.read(File.expandPath("../../lib/rails/locales/pt-BR.ts", import.meta.dirname)),
    );
  });
});

describe("ViewsGeneratorTest", () => {
  it("copies every view with no arguments", async () => {
    await t.runGenerator();

    expect(generated()).toEqual(under("devise", VIEWS));
    await t.assertFile("app/views/devise/sessions/new.html.tse", /devise\/shared\/links/);
  });

  it("copies the views to the scope and renders its shared partials", async () => {
    await t.runGenerator(["user"]);

    expect(generated()).toEqual(under("users", VIEWS));
    await t.assertFile("app/views/users/sessions/new.html.tse", /users\/shared\/links/);
    await t.assertNoFile("app/views/devise/sessions/new.html.tse");
  });

  it("copies only the selected view directories and shared", async () => {
    await t.runGenerator(["-v", "sessions", "registrations"]);

    expect(generated()).toEqual(under("devise", from("sessions", "registrations", "shared")));
  });

  it("copies the mailer views when they are selected", async () => {
    await t.runGenerator(["-v", "mailer"]);

    expect(generated()).toEqual(under("devise", from("mailer", "shared")));
  });
});
