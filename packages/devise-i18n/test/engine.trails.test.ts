import { beforeAll, describe, expect, it } from "vitest";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import { ActionController, type Mapper } from "@blazetrails/actionpack";
import { Conversion, Naming } from "@blazetrails/activemodel";
import { Validations } from "@blazetrails/activemodel/validations";
import { classAttribute, I18n, Logger } from "@blazetrails/activesupport";
import { constSet, extend, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { MockRequest } from "@blazetrails/rack";
import { Application, Trails } from "@blazetrails/trailties";
import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise-i18n";
import { Trailtie } from "../lib/trailtie.js";

export class ApplicationController extends ActionController.Base {
  static {
    constSet(TopLevel, "ApplicationController", this);
  }
}

class App extends Application {
  static {
    Application.register(this, import.meta.dirname);
  }
}

export class User {
  static {
    constSet(TopLevel, "User", this);
    extend(this, Naming);
    extend(this, Devise.Models!);
    include(this, Conversion);
    include(this, Validations);
    classAttribute.call(this, "deviseModules", {
      default: ["databaseAuthenticatable", "recoverable"],
    });
  }

  email = "";
}

describe("Engine", () => {
  let request: MockRequest;
  const app = App.instance();

  beforeAll(async () => {
    app.config.secretKeyBase = "secret_key_base";
    app.config.eagerLoad = false;
    app.config.actionDispatch.showExceptions = "none";
    app.config.logger = Trails.logger = new Logger(null);
    app.routes().append(function (this: Mapper) {
      this.deviseFor("users");
    });
    await app.initializeBang();
    request = new MockRequest(app);
  });

  it("renders the devise-i18n view from a devise controller", async () => {
    I18n.setLocale("fr");
    const response = await request.get("/users/password/new", { HTTP_HOST: "localhost" });
    expect(response.status).toBe(200);
    expect(response.body).toContain("Mot de passe oublié");
  });

  it("puts the trails-i18n files on the load path before its own", () => {
    const paths = I18n.loadPath().map(String);
    const deviseI18n = paths.findIndex((path) => path.endsWith("/rails/locales/ja.ts"));
    for (const feature of ["locale", "pluralization", "ordinals", "transliteration"]) {
      const files = paths.filter((path) => path.includes(`/trails-i18n/lib/rails/${feature}/`));
      expect(files).not.toEqual([]);
      expect(paths.indexOf(files.at(-1)!)).toBeLessThan(deviseI18n);
    }
  });

  it("picks the plural form of a devise error message by the locale's rule", () => {
    const notSaved = (locale: string, count: number) =>
      I18n.t("errors.messages.not_saved", { locale, count, resource: "User" });

    expect(notSaved("ja", 1)).toBe("1 件のエラーが発生したため User は保存されませんでした。");
    expect(notSaved("ja", 2)).toBe("2 件のエラーが発生したため User は保存されませんでした。");
    expect(notSaved("ru", 1)).toBe("User: сохранение не удалось из-за одной ошибки:");
    expect(notSaved("ru", 2)).toBe("User: сохранение не удалось из-за 2 ошибок:");
    expect(notSaved("ru", 5)).toBe("User: сохранение не удалось из-за 5 ошибок:");
    expect(notSaved("ru", 21)).toBe("User: сохранение не удалось из-за одной ошибки:");
  });
});

describe("Trailtie", () => {
  it("names a Symbol locale's files as it does a String's", () => {
    expect(Trailtie.patternFrom([":en", ":fr"])).toBe("{en,fr}");
    expect(Trailtie.patternFrom(["en", "fr"])).toBe("{en,fr}");
  });
});
