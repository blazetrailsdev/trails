import "./trails-helper.js";
import { describe, expect, it, vi } from "vitest";
import { StringInquirer, stripHeredoc } from "@blazetrails/activesupport";
import { App, Deploy, EmberCli, type AppOptions } from "@blazetrails/ember-cli-trails";
import { DevServerProxy } from "@blazetrails/ember-cli-trails/dev-server-proxy";
import { PathSet } from "@blazetrails/ember-cli-trails/path-set";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { Trails } from "@blazetrails/trailties";

describe("EmberCli::App", () => {
  describe("#to_rack", () => {
    it("delegates to `#deploy`", () => {
      const deploy = { toRack: () => "delegated" };
      const app = EmberCli.get("my-app");
      stubDeploy(app, deploy);

      const toRack = app.toRack();

      expect(toRack).toBe("delegated");
    });

    describe("when served by the development server", () => {
      it("proxies to the development server", () => {
        const app = buildApp("frontend", { vite: true, environment: "development" });

        expect(app.toRack()).toBeInstanceOf(DevServerProxy);
      });
    });
  });

  describe("#mountable?", () => {
    it("delegates to `#deploy`", () => {
      const deploy = { isMountable: () => "delegated" };
      const app = EmberCli.get("my-app");
      stubDeploy(app, deploy);

      const mountable = app.isMountable();

      expect(mountable).toBe("delegated");
    });
  });

  describe("#yarn?", () => {
    describe("when configured with the deprecated yarn: true", () => {
      it("returns true", () => {
        const app = new App("with-yarn", { yarn: true });

        const yarn = EmberCli.deprecator().silence(() => app.isYarn());

        expect(yarn).toBe(true);
      });
    });

    describe("when configured with yarn: false", () => {
      it("returns false", () => {
        const app = new App("without-yarn", { yarn: false });

        expect(app.isYarn()).toBe(false);
      });
    });

    describe("when configured with yarn_path alone", () => {
      it("returns true, matching the executable the installer runs", () => {
        const app = new App("with-yarn-path", { yarnPath: "/usr/bin/yarn" });

        expect(app.isYarn()).toBe(true);
      });
    });

    describe("when configured with neither", () => {
      it("returns false", () => {
        const app = new App("without-yarn");

        expect(app.isYarn()).toBe(false);
      });
    });
  });

  describe("#package_manager", () => {
    it("is npm by default", () => {
      const app = new App("with-npm");

      expect(app.packageManager()).toBe("npm");
    });

    it("is the package manager configured", () => {
      const app = new App("with-pnpm", { packageManager: "pnpm" });

      expect(app.packageManager()).toBe("pnpm");
    });
  });

  describe("#pnpm?", () => {
    it("returns true when configured with package_manager: :pnpm", () => {
      const app = new App("with-pnpm", { packageManager: "pnpm" });

      expect(app.isPnpm()).toBe(true);
    });

    it("returns false when configured with another package manager", () => {
      const app = new App("with-yarn", { packageManager: "yarn" });

      expect(app.isPnpm()).toBe(false);
    });
  });

  describe("#bower?", () => {
    describe("when bower.json exists", () => {
      it("returns true", () => {
        const bowerJsonPath = { isExist: () => true };
        stubPaths("bowerJson", bowerJsonPath);
        const app = new App("with bower json");

        const bowerRequired = app.isBower();

        expect(bowerRequired).toBe(true);
      });
    });

    describe("when bower.json is absent", () => {
      it("returns false", () => {
        const bowerJsonPath = { isExist: () => false };
        stubPaths("bowerJson", bowerJsonPath);
        const app = new App("without bower json");

        const bowerRequired = app.isBower();

        expect(bowerRequired).toBe(false);
      });
    });
  });

  describe("#node_engine", () => {
    it("reads engines.node from the application's package.json", async () => {
      stubPackageJson('{"engines":{"node":">= 20.19.0"}}');
      const app = new App("with node engine");

      expect(await app.nodeEngine()).toBe(">= 20.19.0");
    });

    it("returns nil when the package.json declares no engines", async () => {
      stubPackageJson('{"name":"frontend"}');
      const app = new App("without engines");

      expect(await app.nodeEngine()).toBeNull();
    });

    it("returns nil when the package.json is absent", async () => {
      stubPaths("packageJson", { isExist: () => false });
      const app = new App("without package json");

      expect(await app.nodeEngine()).toBeNull();
    });

    it("returns nil when the package.json is malformed", async () => {
      stubPackageJson("{");
      const app = new App("with malformed package json");

      expect(await app.nodeEngine()).toBeNull();
    });
  });

  describe("#package_manager_spec", () => {
    it("reads packageManager from the application's package.json", async () => {
      stubPackageJson('{"packageManager":"pnpm@10.0.0"}');
      const app = new App("with package manager");

      expect(await app.packageManagerSpec()).toBe("pnpm@10.0.0");
    });

    it("returns nil when the package.json declares no packageManager", async () => {
      stubPackageJson('{"name":"frontend"}');
      const app = new App("without package manager");

      expect(await app.packageManagerSpec()).toBeNull();
    });

    it("returns nil when the package.json is absent", async () => {
      stubPaths("packageJson", { isExist: () => false });
      const app = new App("without package json");

      expect(await app.packageManagerSpec()).toBeNull();
    });
  });

  describe.runIf(ENV["EMBER_APPS"])("#compile", () => {
    it("exits with exit status of 0", { timeout: 300_000 }, async () => {
      const passed = await EmberCli.get("my-app").compile();

      expect(passed).toBe(true);
    });
  });

  describe.runIf(ENV["EMBER_APPS"])("#test", () => {
    it("exits with exit status of 0", { timeout: 310_000 }, async () => {
      const passed = await Timeout.timeout(300, null, null, () => EmberCli.get("my-app").test());

      expect(passed).toBe(true);
    });
  });

  describe("#index_html", () => {
    it("remaps a Vite build's root-relative URLs onto the mount point", async () => {
      const app = buildApp("frontend", { vite: true, environment: "test" });
      stubDeployedIndexHtml(
        app,
        stripHeredoc(`
          <html><head>
          <script type="module" src="/@embroider/virtual/vendor.js"></script>
          <link rel="stylesheet" href="/assets/app.css">
          <script type="module" src="https://cdn.example.com/analytics.js"></script>
          <script src="//cdn.example.com/protocol-relative.js"></script>
          <link rel="stylesheet" href="/admin/already-mounted.css">
          </head><body></body></html>
        `),
      );

      const indexHtml = await app.indexHtml({ head: "", body: "", mountPoint: "/admin" });

      expect(indexHtml).toContain(`src="/admin/@embroider/virtual/vendor.js"`);
      expect(indexHtml).toContain(`href="/admin/assets/app.css"`);
      expect(indexHtml).toContain(`src="https://cdn.example.com/analytics.js"`);
      expect(indexHtml).toContain(`src="//cdn.example.com/protocol-relative.js"`);
      expect(indexHtml).toContain(`href="/admin/already-mounted.css"`);
      expect(indexHtml).not.toContain(`/admin/admin/`);
    });

    it("leaves the document alone when mounted at the root", async () => {
      const app = buildApp("frontend", { vite: true, environment: "test" });
      const content = `<html><head><script src="/assets/app.js"></script></head><body></body></html>`;
      stubDeployedIndexHtml(app, content);

      const indexHtml = await app.indexHtml({ head: "", body: "", mountPoint: "/" });

      expect(indexHtml).toContain(`src="/assets/app.js"`);
    });

    it("leaves a classic build alone", async () => {
      const app = buildApp("frontend", { vite: false, environment: "test" });
      const content = `<html><head><script src="/assets/app.js"></script></head><body></body></html>`;
      stubDeployedIndexHtml(app, content);

      const indexHtml = await app.indexHtml({ head: "", body: "", mountPoint: "/admin" });

      expect(indexHtml).toContain(`src="/assets/app.js"`);
    });
  });

  describe("#root_path", () => {
    it("delegates to PathSet", () => {
      const rootPath = new Pathname(".");
      stubPaths("root", rootPath);
      const app = new App("foo");

      expect(app.rootPath()).toEqual(rootPath);
    });
  });

  describe("#dist_path", () => {
    it("delegates to PathSet", () => {
      const distPath = new Pathname(".");
      stubPaths("dist", distPath);
      const app = new App("foo");

      expect(app.distPath()).toEqual(distPath);
    });
  });

  describe("#dev_server?", () => {
    describe("with a Vite-based application in development", () => {
      it("returns true", () => {
        const app = buildApp("frontend", { vite: true, environment: "development" });

        expect(app.isDevServer()).toBe(true);
      });

      it("returns false when the development server is disabled", () => {
        const app = buildApp("frontend", {
          vite: true,
          environment: "development",
          devServer: false,
        });

        expect(app.isDevServer()).toBe(false);
      });

      it("returns false when another strategy is configured for the environment", () => {
        const app = buildApp("frontend", {
          vite: true,
          environment: "development",
          deploy: { development: Deploy.File },
        });

        expect(app.isDevServer()).toBe(false);
      });
    });

    describe("with a classic application in development", () => {
      it("returns false", () => {
        const app = buildApp("frontend", { vite: false, environment: "development" });

        expect(app.isDevServer()).toBe(false);
      });
    });

    describe("outside of development", () => {
      it("returns false", () => {
        const app = buildApp("frontend", { vite: true, environment: "test" });

        expect(app.isDevServer()).toBe(false);
      });
    });
  });

  describe("#build", () => {
    describe("when served by the development server", () => {
      it("starts the development server instead of building", async () => {
        const app = buildApp("frontend", { vite: true, environment: "development" });
        const devServer = { start: vi.fn(async () => true) };
        vi.spyOn(app, "devServer").mockReturnValue(devServer as never);
        vi.spyOn(app, "compile").mockResolvedValue(true);

        await app.build();

        expect(devServer.start).toHaveBeenCalled();
        expect(app.compile).not.toHaveBeenCalled();
      });
    });
  });

  function buildApp(
    name: string,
    { vite, environment, ...options }: { vite: boolean; environment: string } & AppOptions,
  ): App {
    vi.spyOn(Trails, "env", "get").mockReturnValue(new StringInquirer(environment) as never);
    vi.spyOn(EmberCli, "env").mockReturnValue(environment);
    vi.spyOn(PathSet.prototype, "isVite").mockReturnValue(vite);

    return new App(name, options);
  }

  function stubDeploy(app: App, deploy: object): void {
    vi.spyOn(app as never as { deploy(): object }, "deploy").mockReturnValue(deploy);
  }

  function stubDeployedIndexHtml(app: App, html: string): void {
    stubDeploy(app, { indexHtml: async () => html });
  }

  function stubPackageJson(contents: string): void {
    stubPaths("packageJson", { isExist: () => true, read: async () => contents });
  }

  function stubPaths(method: "bowerJson" | "packageJson" | "root" | "dist", value: object): void {
    vi.spyOn(PathSet.prototype, method).mockReturnValue(value as Pathname);
  }
});
