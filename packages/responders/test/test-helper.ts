import { Conversion, Naming } from "@blazetrails/activemodel";
import { Validations } from "../../activemodel/lib/validations.js";
import { RouteSet } from "@blazetrails/actionpack";
import { include, extend } from "@blazetrails/ruby-compat";
import { I18n } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { Engine } from "@blazetrails/trailties/engine";
import { Responders } from "../lib/index.js";
import { en } from "./locales/en.js";

I18n.setEnforceAvailableLocales(true);
const enPath = File.expandPath("locales/en.js", import.meta.dirname);
I18n.registerLocaleModule(enPath, { en });
I18n.loadPath().push(enPath);
await I18n.reloadBang();

export const Routes = new RouteSet();
Routes.draw(function () {
  this.resources("news");
  this.get("/admin/:action", { controller: "admin/addresses" });
  this.get("/:controller(/:action(/:id))");
});
Object.assign(Responders, { Routes });

export class Model {
  static {
    include(this, Conversion);
    include(this, Validations);
  }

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

export const MyEngine: { name: string; Business?: typeof Business } = { name: "MyEngine" };

class Business extends Engine {
  static {
    Engine.register(this, import.meta.dirname);
    this.isolateNamespace(MyEngine);
    extend(this, Naming);
  }
}

MyEngine.Business = Business;
