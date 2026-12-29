import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { getOsAsync } from "@blazetrails/ruby-compat/os-adapter";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { HTML } from "@blazetrails/html-sanitizer";
import { Configuration } from "../../lib/application/configuration.js";
import { Custom } from "../../lib/application/configuration.js";
import { Configuration as EngineConfiguration } from "../../lib/engine/configuration.js";
import { RAILS_VERSION } from "../../lib/gem-version.js";

describe("Configuration#loadDefaults 7.1", () => {
  it("assigns action_view and action_text sanitizer_vendor from best_supported_vendor", () => {
    const c = new Configuration(new Pathname("/app"));
    c.set("activeRecord", { encryption: {} });
    c.set("actionView", {});
    c.set("actionText", {});

    c.loadDefaults("7.1");

    const bestSupportedVendor = HTML.Sanitizer.bestSupportedVendor();
    expect((c.get("actionView") as Record<string, unknown>).sanitizerVendor).toBe(
      bestSupportedVendor,
    );
    expect((c.get("actionText") as Record<string, unknown>).sanitizerVendor).toBe(
      bestSupportedVendor,
    );
  });

  it("leaves sanitizer_vendor unset before 7.1", () => {
    const c = new Configuration(new Pathname("/app"));
    c.set("actionView", {});

    c.loadDefaults("7.0");

    expect(c.get("actionView")).not.toHaveProperty("sanitizerVendor");
  });
});

describe("Configuration#databaseConfiguration", () => {
  it("names a Symbol key of database.yml", async () => {
    const fs = getFs();
    const root = await fs.mkdtemp!(`${(await getOsAsync()).tmpdir()}/database-yml-`);
    try {
      await fs.mkdir!(`${root}/config`);
      await fs.writeFile!(`${root}/config/database.yml`, "development:\n  :adapter: sqlite3\n");
      const config = await new Configuration(new Pathname(root)).databaseConfiguration();
      expect(config).toEqual({ development: { adapter: "sqlite3" } });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("Configuration#loadDefaults with a Float", () => {
  it("renders a whole-valued Float with its decimal point", () => {
    const c = new Configuration(new Pathname("/app"));

    c.loadDefaults(8.0);

    expect(rbObjAsString(c.loadedConfigVersion)).toBe("8.0");
  });

  it("loads the version the dummy application computes", () => {
    const c = new Configuration(new Pathname("/app"));

    c.loadDefaults(parseFloat(RAILS_VERSION.STRING));

    expect(rbObjAsString(c.loadedConfigVersion)).toBe(
      `${RAILS_VERSION.MAJOR}.${RAILS_VERSION.MINOR}`,
    );
  });

  it("raises with the Float's string for an unknown version", () => {
    const c = new Configuration(new Pathname("/app"));

    expect(() => c.loadDefaults(4.0)).toThrow('Unknown version "4.0"');
  });
});

describe("prototype-chain method_missing", () => {
  it("a subclass with a #private field still answers the dynamic names", () => {
    class Sub extends Custom {
      #secret = 1;
      secret(): number {
        return this.#secret;
      }
    }
    const sub = new Sub();
    expect(sub.secret()).toBe(1);
    sub.payment = "stripe";
    expect(sub.payment).toBe("stripe");
    expect("anything" in sub).toBe(true);
    expect(sub instanceof Custom).toBe(true);
    expect(Object.getPrototypeOf(sub)).toBe(Sub.prototype);
  });
});

describe("Application::Configuration#paths", () => {
  it("adds the application paths once, in configuration.rb:399-406 order", () => {
    const c = new Configuration(new Pathname("/app"));
    const keys = c.paths().keys();
    const appKeys = keys.slice(keys.indexOf("config/database"));
    expect(appKeys).toEqual([
      "config/database",
      "config/environment",
      "lib/templates",
      "log",
      "public",
      "public/javascripts",
      "public/stylesheets",
      "tmp",
    ]);
    expect(c.paths()).toBe(c.paths());
    expect(c.paths().keys()).toEqual(keys);
  });
});

describe("Configuration#generators", () => {
  it("is app_generators itself, so an application's settings reach an engine's copy", () => {
    const c = new Configuration(new Pathname("/app"));
    expect(c.generators()).toBe(c.appGenerators());
    expect(new EngineConfiguration().generators()).not.toBe(c.appGenerators());
  });
});
