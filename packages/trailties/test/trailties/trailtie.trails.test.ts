import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { onLoad, resetLoadHooks, runLoadHooks } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Application } from "../../lib/application.js";
import { Trails } from "../../lib/trails.js";
import { Trailtie, resetTrailtieRegistry } from "../../lib/trailtie.js";
import { Configuration } from "../../lib/trailtie/configuration.js";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { Configurable } from "../../lib/trailtie/configurable.js";

describe("Trailtie (trails-only)", () => {
  let restoreRegistry: () => void;

  beforeEach(() => {
    restoreRegistry = resetTrailtieRegistry();
  });

  afterEach(() => {
    restoreRegistry();
  });

  it("non-rake block defined in superclass of railtie is also executed", async () => {
    const ran: string[] = [];
    class P extends Trailtie {}
    Trailtie.register(P);
    P.console(() => ran.push("p"));
    class C extends P {}
    Trailtie.register(C);
    await C.instance().runConsoleBlocks({});
    expect(ran).toEqual(["p"]);
  });

  it("names Configurable under Trailtie when it is loaded on its own", () => {
    expect(rbModName(Configurable)).toBe("Trails::Trailtie::Configurable");
  });

  it("runs inherited for an unregistered superclass first, at its subclass's call site", async () => {
    const appClass = Trails.appClass;
    const configured: unknown[] = [];
    onLoad("before_configuration", { yield: true }, (base: unknown) => configured.push(base));
    const root = Dir.mktmpdir("inherited");
    try {
      class BaseApp extends Application {}
      class App extends BaseApp {}
      Application.register(App, root);
      expect(configured).toEqual([BaseApp, App]);
      expect([BaseApp.calledFrom(), App.calledFrom()]).toEqual([root, root]);
      expect(Trails.appClass).toBe(App);
    } finally {
      Trails.appClass = appClass;
      await FileUtils.rmRfAsync(root);
    }
  });

  const HOOKS = [
    ["beforeConfiguration", "before_configuration"],
    ["beforeInitialize", "before_initialize"],
    ["beforeEagerLoad", "before_eager_load"],
    ["afterInitialize", "after_initialize"],
    ["afterRoutesLoaded", "after_routes_loaded"],
  ] as const;
  afterEach(() => {
    resetLoadHooks();
  });

  for (const [hook, rubyName] of HOOKS) {
    it(`Configuration#${hook} block runs when ${hook} hook fires`, () => {
      const seen: unknown[] = [];
      new Configuration()[hook]((arg) => seen.push(arg));
      runLoadHooks(rubyName, "marker");
      expect(seen).toContain("marker");
    });
  }

  it("Configurable seal sees through an anonymous intermediate class", () => {
    class AnonSealed extends Trailtie {}
    include(AnonSealed, Configurable);
    const Anon = class extends AnonSealed {};
    class Grand extends Anon {}
    expect(() => Trailtie.register(Grand)).toThrow(
      "You cannot inherit from a Trails::Railtie child",
    );
  });

  it("Configurable seals a class — single and multi-level inheritance", () => {
    class SealedTie extends Trailtie {}
    include(SealedTie, Configurable);
    class Direct extends SealedTie {}
    class Mid extends SealedTie {}
    class Deep extends Mid {}
    expect(() => Trailtie.register(Direct)).toThrow(
      "You cannot inherit from a Trails::Railtie child",
    );
    expect(() => Trailtie.register(Deep)).toThrow(
      "You cannot inherit from a Trails::Railtie child",
    );
  });

  it("returns registered subclasses sorted by load order, excluding abstract entries", () => {
    class Early extends Trailtie {}
    Trailtie.register(Early);
    class Late extends Trailtie {}
    Trailtie.register(Late);
    const list = Trailtie.subclasses();
    expect(list.indexOf(Late)).toBeGreaterThan(list.indexOf(Early));
    expect(list.every((s) => !s.isAbstractRailtie())).toBe(true);
  });

  it("sends a class-level read or write of an instance attribute to the instance", () => {
    class Foo extends Trailtie {
      declare static files: string[];
      declare static plain: number;
      declare static greet: (name: string) => string;
      private _files: string[] = [];
      get files(): string[] {
        return this._files;
      }
      set files(files: string[]) {
        this._files = files;
      }
      greet(name: string): string {
        return `hello ${name}`;
      }
    }
    Trailtie.register(Foo);
    Foo.files = ["a"];
    Foo.files.push("b");
    expect(Object.hasOwn(Foo, "files")).toBe(false);
    expect(Foo.instance().files).toEqual(["a", "b"]);
    expect(Foo.greet("you")).toBe("hello you");
    Foo.plain = 1;
    expect(Object.hasOwn(Foo, "plain")).toBe(true);
  });
});
