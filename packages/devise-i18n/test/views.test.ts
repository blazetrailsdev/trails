import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import { I18n } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import {
  DeviseI18nViewsApp,
  initializeViewsAppBang,
  TestController,
} from "./support/devise-i18n-views-app.js";

const LOCALES = File.expandPath("../lib/rails/locales", import.meta.dirname);

function deviseViews(): string[] {
  return Dir.glob(File.expandPath("../../devise/app/views/**/*.html.tse", import.meta.dirname))
    .map((viewPath) => viewPath.split("/").slice(-3).join("/"))
    .map((viewPath) => viewPath.split(".")[0]);
}

function availableLocales(): string[] {
  return Dir.glob(File.join(LOCALES, "*.ts"))
    .map((localePath) => localePath.split("/").at(-1)!)
    .map((localePath) => localePath.split(".")[0]);
}

class TestControllerTest extends TestCase {
  static {
    this.tests(TestController);
  }
}

let tc: TestControllerTest;

beforeAll(initializeViewsAppBang);

beforeEach(async ({ task }) => {
  tc = new TestControllerTest(task.name);
  tc.routes = DeviseI18nViewsApp.instance().routes();
  await tc.beforeSetup();
});

afterEach(() => {
  I18n.setLocale("en");
});

async function renderDeviseView(): Promise<string> {
  DeviseI18nViewsApp.useDeviseViewsBang();
  await tc.get("index");
  return tc.response.body.replaceAll("&#39;", "'");
}

async function renderDeviseI18nView(): Promise<string> {
  DeviseI18nViewsApp.useDeviseI18nViewsBang();
  await tc.get("index");
  return tc.response.body.replaceAll("&#39;", "'");
}

for (const viewPath of deviseViews()) {
  describe(`${viewPath}`, () => {
    beforeEach(async () => {
      await initializeViewsAppBang();
      DeviseI18nViewsApp.viewToRender = viewPath;
      I18n.setAvailableLocales(availableLocales());
    });

    it("is the same as the devise view when rendered with English", async () => {
      I18n.setLocale("en");
      expect(await renderDeviseI18nView()).toEqual(await renderDeviseView());
    });

    for (const locale of availableLocales()) {
      describe(locale, () => {
        beforeEach(() => {
          I18n.setLocale(locale);
        });

        it("is rendered without error", async () => {
          await renderDeviseI18nView();
        });
      });
    }
  });
}

describe("capitalization special cases", () => {
  beforeEach(() => {
    DeviseI18nViewsApp.viewToRender = "devise/registrations/edit";
  });

  it("retains capitalization of German nouns", async () => {
    I18n.setLocale("de");
    expect(await renderDeviseI18nView()).toContain(
      "User konnte wegen eines Fehlers nicht gespeichert werden:",
    );
  });

  it("downcases non-German nouns", async () => {
    I18n.setLocale("en");
    expect(await renderDeviseI18nView()).toContain(
      "1 error prohibited this user from being saved:",
    );
  });
});
