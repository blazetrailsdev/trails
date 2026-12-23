import "../../actionview/test/support/setup-compile-template.js";
import "@blazetrails/activesupport/testing/autorun";
import { Conversion, Naming, type Errors } from "@blazetrails/activemodel";
import { Validations } from "@blazetrails/activemodel/validations";
import { ActionController, ActionDispatch, FlashHash, RouteSet } from "@blazetrails/actionpack";
import { I18n } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constSet, extend, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Engine } from "@blazetrails/trailties/engine";
import { Responders } from "../lib/index.js";
import { en } from "./locales/en.js";

I18n.setEnforceAvailableLocales(true);
const enPath = File.expandPath("locales/en.js", import.meta.dirname);
I18n.registerLocaleModule(enPath, { en });
I18n.loadPath().push(enPath);
await I18n.reloadBang();

export const Routes = new RouteSet();
constSet(Responders, "Routes", Routes);
Routes.draw(function () {
  this.resources("news");
  ActionDispatch.deprecator().silence(() => {
    this.get("/admin/:action", { controller: "admin/addresses" });
    this.get("/:controller(/:action(/:id))");
  });
});

export class ApplicationController extends ActionController.Base {
  static {
    include(this, Routes.urlHelpers());
    this.viewPaths(File.join(import.meta.dirname, "views"));
    this.respondTo("html", "xml");
  }
}

declare module "@blazetrails/actionpack" {
  interface FlashHash {
    usedKeys(): Set<string>;
  }
}

FlashHash.prototype.usedKeys = function (this: { _discard: Set<string> }): Set<string> {
  return this._discard;
};

export class Model {
  static {
    include(this, Conversion);
    include(this, Validations);
  }

  declare errors: Errors;
  persisted: unknown;
  updatedAt: unknown;

  isPersisted(): unknown {
    return this.persisted;
  }

  toXml(..._args: unknown[]): string {
    return "<xml />";
  }

  constructor(updatedAt: unknown = null) {
    this.persisted = true;
    this.updatedAt = updatedAt;
  }
}

export class Address extends Model {}

export class User extends Model {}

export class News extends Model {}

export const MyEngine = { name: "MyEngine" } as { name: string; Business: typeof Business };
constSet(TopLevel, "MyEngine", MyEngine);

export class Business extends Engine {
  static {
    constSet(MyEngine, "Business", this);
    Engine.register(this, import.meta.dirname);
    this.isolateNamespace(MyEngine);
    extend(this, Naming);
  }
}
