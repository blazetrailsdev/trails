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
});

describe("Trailtie", () => {
  it("names a Symbol locale's files as it does a String's", () => {
    expect(Trailtie.patternFrom([":en", ":fr"])).toBe("{en,fr}");
    expect(Trailtie.patternFrom(["en", "fr"])).toBe("{en,fr}");
  });
});
