import { afterEach, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import ts from "typescript-5";
import { TopLevel, rbFLoad } from "@blazetrails/ruby-compat";
import { buildViews } from "../lib/build-views.js";
import { buildOpenapi } from "../lib/plugins/openapi.js";

type Seats = Record<string, unknown>;
const seats = TopLevel as unknown as Seats;
const global = globalThis as unknown as Seats;

function scratchApp(): string {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "trails-tsc-init-"));
  const write = (rel: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
    fs.writeFileSync(path.join(cwd, rel), body);
  };
  write("app/views/audits/show.html.tse", "audit");
  write(
    "app/models/audit.js",
    'export class Audit extends globalThis.TrailsTscBase { static { this.hasOneAttached("report"); } }\n',
  );
  write(
    "config/initializers/hub-database.js",
    'import { Audit } from "../../app/models/audit.js";\nglobalThis.TrailsTscAudit = Audit;\n',
  );
  return cwd;
}

function application(cwd: string, initialized: boolean, helperNames: string[] = []) {
  const ran: string[] = [];
  const app = {
    _initialized: initialized,
    config: { root: cwd },
    isInitialized: () => app._initialized,
    async initializeBang() {
      ran.push("active_storage.attached");
      (global.TrailsTscBase as Seats).hasOneAttached = (name: string) => ran.push(name);
      ran.push("load_config_initializers");
      await rbFLoad(path.join(cwd, "config/initializers/hub-database.js"));
      app._initialized = true;
      return app;
    },
    reloadRoutesUnlessLoaded: async () => true,
    routes: () => ({
      routes: () => [],
      namedRoutes: { helperNames: () => helperNames },
      mountedHelpers: () => class {},
    }),
    railties: () => [],
  };
  return { app, ran };
}

describe("buildViews initializers", () => {
  afterEach(() => {
    delete seats.Trails;
    delete seats.Devise;
    delete global.TrailsTscBase;
    delete global.TrailsTscAudit;
  });

  it.each([
    ["buildViews", buildViews],
    ["buildOpenapi", buildOpenapi],
  ])("%s boots without warming the schema cache", async (_name, build) => {
    const cwd = scratchApp();
    global.TrailsTscBase = class {};
    const { app } = application(cwd, false);
    const activeRecord = { warmSchemaCache: true };
    Object.assign(app.config, { activeRecord });
    seats.Trails = { application: app };
    await build({ cwd });
    expect(activeRecord.warmSchemaCache).toBe(false);
  });

  it("names the initializer that reads a browser-only global", async () => {
    const cwd = scratchApp();
    fs.writeFileSync(path.join(cwd, "config/initializers/hub-database.js"), "location.host;\n");
    seats.Trails = { application: application(cwd, false).app };
    global.TrailsTscBase = class {};
    await expect(buildViews({ cwd })).rejects.toThrow(
      "config/initializers/hub-database.js: location is not defined",
    );
  });

  it("names the routes file whose draw block reads a browser-only global", async () => {
    const cwd = scratchApp();
    fs.writeFileSync(path.join(cwd, "config/routes.js"), "location.host;\n");
    const { app } = application(cwd, true);
    const reloadRoutesUnlessLoaded = () => rbFLoad(path.join(cwd, "config/routes.js"));
    seats.Trails = { application: { ...app, reloadRoutesUnlessLoaded } };
    await expect(buildViews({ cwd })).rejects.toThrow("config/routes.js: location is not defined");
  });

  it("loads config/initializers after the engine initializers by initializing the application", async () => {
    const cwd = scratchApp();
    global.TrailsTscBase = class {};
    const { app, ran } = application(cwd, false);
    seats.Trails = { application: app };

    const { files } = await buildViews({ cwd });

    expect(files).toEqual(["audits/show.html.tse"]);
    expect(ran).toEqual(["active_storage.attached", "load_config_initializers", "report"]);
    expect(app.isInitialized()).toBe(true);
    expect(global.TrailsTscAudit).toBeDefined();
  });

  it("does not initialize an application that is already initialized", async () => {
    const cwd = scratchApp();
    global.TrailsTscBase = class {};
    const { app, ran } = application(cwd, true);
    seats.Trails = { application: app };

    await buildViews({ cwd });

    expect(ran).toEqual([]);
    expect(global.TrailsTscAudit).toBeUndefined();
  });

  it("types a view's route helpers from the drawn named routes", async () => {
    const cwd = scratchApp();
    const write = (rel: string, body: string) => {
      fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
      fs.writeFileSync(path.join(cwd, rel), body);
    };
    write(
      "node_modules/@blazetrails/actionview/package.json",
      '{ "name": "@blazetrails/actionview", "types": "index.d.ts" }',
    );
    write(
      "node_modules/@blazetrails/actionview/index.d.ts",
      "export interface TemplateRegistry {}\nexport type TemplateLocals<T> = T;\nexport type DeriveLocalName<P> = string;\nexport type RenderOptions<P, A> = { partial: P; locals?: object };\nexport declare class Base { render(...args: unknown[]): string; }\nexport declare const TopLevel: {};\nexport interface ConstantTable {}\nexport interface ViewAssigns {}\nexport type ControllerDelegate = never;",
    );
    write("app/views/audits/show.html.tse", "<%= this.auditsPath() %><%= this.reportsPath() %>");
    global.TrailsTscBase = class {};
    const { app } = application(cwd, true, ["auditsPath", "auditsUrl"]);
    seats.Trails = { application: app };

    await buildViews({ cwd });

    const shim = path.join(cwd, ".trails/views/audits/show.html.tse.ts");
    expect(fs.readFileSync(shim, "utf8")).not.toContain("`${string}Path`");
    const program = ts.createProgram([shim], {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ESNext,
    });
    const codes = ts
      .getPreEmitDiagnostics(program)
      .filter((d) => d.file?.fileName === shim)
      .map((d) => `${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`);
    expect(codes).toHaveLength(1);
    expect(codes[0]).toMatch(/^2339 Property 'reportsPath' does not exist/);
  });

  it("builds an app that loads the Devise namespace without Devise", async () => {
    const cwd = scratchApp();
    global.TrailsTscBase = class {};
    seats.Trails = { application: application(cwd, true).app };
    seats.Devise = {};
    await expect(buildViews({ cwd })).resolves.toMatchObject({ count: 1 });
  });

  it("types the helpers each Devise mapping defines, with the mapping's model", async () => {
    const cwd = scratchApp();
    const write = (rel: string, body: string) => {
      fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
      fs.writeFileSync(path.join(cwd, rel), body);
    };
    write(
      "node_modules/@blazetrails/actionview/package.json",
      '{ "name": "@blazetrails/actionview", "types": "index.d.ts" }',
    );
    write(
      "node_modules/@blazetrails/actionview/index.d.ts",
      "export interface TemplateRegistry {}\nexport type TemplateLocals<T> = T;\nexport type DeriveLocalName<P> = string;\nexport type RenderOptions<P, A> = { partial: P; locals?: object };\nexport declare class Base { render(...args: unknown[]): string; }\nexport declare const TopLevel: {};\nexport interface ConstantTable {}\nexport interface ViewAssigns {}\nexport type ControllerDelegate = never;",
    );
    write(
      "node_modules/@blazetrails/actionpack/package.json",
      '{ "name": "@blazetrails/actionpack", "types": "index.d.ts" }',
    );
    write(
      "node_modules/@blazetrails/actionpack/index.d.ts",
      "export declare namespace ActionController { class Base {} class API {} }",
    );
    write("package.json", '{ "type": "module" }');
    write("app/models/blog/two-factor-user.ts", "export class TwoFactorUser { handle = 'ada'; }\n");
    write("engine/app/models/blog/two-factor-user.ts", "export class TwoFactorUser {}\n");
    const uses = `const user = await this.currentTwoFactorUser();
      const handle: string | undefined = user?.handle;
      const signedIn: boolean = await this.isTwoFactorUserSignedIn();
      const session: Record<string, unknown> | null = await this.twoFactorUserSession();
      const gem: unknown = await this.currentGemUser();
      user.handle;`;
    write(
      "app/views/audits/show.html.tse",
      `<% ${uses} %><%= this.authenticateTwoFactorUserBang() %>`,
    );
    write(
      "app/controllers/plans-controller.ts",
      `import { ActionController } from "@blazetrails/actionpack";
      export class PlansController extends ActionController.Base {
        async show() { await this.authenticateTwoFactorUserBang({ force: true }); ${uses} }
      }`,
    );
    write(
      "app/mailers/plan-mailer.ts",
      'import { Base } from "@blazetrails/actionmailer";\nexport class PlanMailer extends Base {}\n',
    );
    write("app/views/plan-mailer/notice.html.tse", "notice");
    global.TrailsTscBase = class {};
    const { app } = application(cwd, true);
    const files = {
      [path.join(cwd, "app/models/blog/two-factor-user.ts")]: "Blog::TwoFactorUser",
      [path.join(cwd, "app/models/blog/two-factor-user")]: "Blog::TwoFactorUser",
      [path.join(cwd, "engine/app/models/blog/two-factor-user.ts")]: "Blog::TwoFactorUser",
    };
    seats.Trails = {
      application: { ...app, autoloaders: { main: { allExpectedCpaths: async () => files } } },
    };
    seats.Devise = {
      mappings: {
        two_factor_user: {
          name: "two_factor_user",
          scopedPath: "two_factor_users",
          className: "::Blog::TwoFactorUser",
        },
        gem_user: { name: "gem_user", scopedPath: "gem_users", className: "GemUser" },
      },
    };

    await buildViews({ cwd });

    const shim = (rel: string) => path.join(cwd, `.trails/views/${rel}.html.tse.ts`);
    expect(fs.readFileSync(shim("plan-mailer/notice"), "utf8")).not.toContain("TwoFactorUser");
    const controller = path.join(cwd, "app/controllers/plans-controller.ts");
    const program = ts.createProgram(
      [shim("audits/show"), controller, path.join(cwd, ".trails/routes-augmentation.d.ts")],
      {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        types: [],
        moduleResolution: ts.ModuleResolutionKind.Node16,
        module: ts.ModuleKind.Node16,
        target: ts.ScriptTarget.ESNext,
      },
    );
    const errors = (file: string) =>
      ts
        .getPreEmitDiagnostics(program, program.getSourceFile(file))
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    expect(errors(controller)).toEqual(["'user' is possibly 'null'."]);
    expect(errors(shim("audits/show"))).toEqual([
      "'user' is possibly 'null'.",
      expect.stringMatching(/^Property 'authenticateTwoFactorUserBang' does not exist/),
    ]);
  });

  it("scopes an isolated engine's route helpers to its namespace and the mounted proxy", async () => {
    const cwd = scratchApp();
    const write = (rel: string, body: string) => {
      fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
      fs.writeFileSync(path.join(cwd, rel), body);
    };
    write(
      "engine/app/controllers/bukkits/plans-controller.ts",
      "export class PlansController {}\n",
    );
    write(
      "engine/app/controllers/bukkits/base-controller.ts",
      'import { ActionController } from "@blazetrails/actionpack";\nexport class BaseController extends ActionController.Base {}\n',
    );
    write(
      "engine/app/controllers/bukkits/child-controller.ts",
      'import { BaseController } from "./base-controller.js";\nexport class ChildController extends BaseController {\n  rootPath() { return "/"; }\n}\n',
    );
    write(
      "engine/app/controllers/bukkits/hosted-controller.ts",
      'import { HostsController } from "../../../../app/controllers/hosts-controller.js";\nexport class HostedController extends HostsController {}\n',
    );
    write(
      "app/controllers/hosts-controller.ts",
      'import { ActionController } from "@blazetrails/actionpack";\nexport class HostsController extends ActionController.Base {}\n',
    );
    write(
      "engine/app/controllers/bukkits/merged-controller.ts",
      'import { ActionController } from "@blazetrails/actionpack";\nexport class MergedController extends ActionController.Base {}\nexport interface MergedController {\n  rootPath(): string;\n}\n',
    );
    write(
      "engine/app/controllers/concerns/rooted.ts",
      "export const Rooted = {\n  rootPath(): Root { return '/'; },\n};\nexport interface Plan { id: number }\nexport type Root = string & { plan?: Plan };\n",
    );
    write(
      "engine/app/controllers/bukkits/included-controller.ts",
      'import { ActionController } from "@blazetrails/actionpack";\nimport { Rooted } from "../concerns/rooted.js";\ntype Included<M> = { [K in keyof M]: M[K] };\nexport class IncludedController extends ActionController.Base {\n  home() { return this.rootPath().plan?.id; }\n  audits() { return this.auditsPath(); }\n}\nexport interface IncludedController extends Included<typeof Rooted> {}\n',
    );
    write("app/views/bukkits/plans/index.html.tse", "engine");
    write("app/views/layouts/bukkits/application.html.tse", "layout");
    write(
      "test/support/plans-test-case.ts",
      `import { Engine as BukkitsEngine } from "../../engine/lib/bukkits/engine.js";
import { Engine } from "../../other/engine.js";
export class PlansControllerTest {
  static { include(this, (constGet(Object, "Bukkits::Engine") as any).routes().urlHelpers()); }
}
export class OtherTest {
  static { include(this, (constGet(Object, "Other::Engine") as any).routes().urlHelpers()); }
}
export class ImportedTest {
  static { include(this, BukkitsEngine.routes().urlHelpers()); }
}
export class UnknownTest {
  static { include(this, Engine.routes().urlHelpers()); }
}
export class ScopedTest {
  static { include(this, Bukkits.Engine.instance().routes().urlHelpers()); }
}
class PrivateTest {
  static { include(this, BukkitsEngine.routes().urlHelpers()); }
  static { include(this, Addons.Engine.routes().urlHelpers()); }
}
export class HostTest {
  static { include(this, Trails.application.routes().urlHelpers()); }
}
`,
    );
    const engineRoutes = { namedRoutes: { helperNames: () => ["plansPath", "plansUrl"] } };
    write(
      "engine/app/mailers/bukkits/plan-mailer.ts",
      'import { ActionMailer } from "@blazetrails/actionmailer";\nexport class PlanMailer extends ActionMailer.Base {}\n',
    );
    write("engine/lib/bukkits/engine.ts", "export class Engine {}\n");
    write("other/engine.ts", "export class Engine {}\n");
    write("app/views/bukkits/plan-mailer/notice.html.tse", "mailer");
    write(
      "app/mailers/bukkits/plan-mailer.ts",
      'import { Base } from "@blazetrails/actionmailer";\nexport class PlanMailer extends Base {}\n',
    );
    write(
      "engine/test/own.test.ts",
      "export class OwnTest {\n  static { include(this, Engine.routes().urlHelpers()); }\n}\n",
    );
    class Engine {
      config = { defaultScope: { module: "bukkits" } };
      isolated = () => true;
      root = () => path.join(cwd, "engine");
      paths = () => ({
        get: (dir: string) => ({ existent: () => [path.join(cwd, "engine", dir)] }),
      });
      routes = () => engineRoutes;
    }
    class Mounted {
      _bukkits() {
        return { routes: engineRoutes };
      }
      bukkits() {}
    }
    Object.defineProperty(Engine, "name", { value: "Bukkits::Engine" });
    class Addons extends Engine {
      override config = { defaultScope: { module: "addons" } };
      override root = () => path.join(cwd, "addons");
      override paths = () => ({ get: () => ({ existent: () => [] }) });
      override routes = () => ({ namedRoutes: { helperNames: () => ["addonsPath"] } });
    }
    Object.defineProperty(Addons, "name", { value: "Addons::Engine" });
    global.TrailsTscBase = class {};
    const { app } = application(cwd, true, ["auditsPath", "auditsUrl", "rootPath", "plansPath"]);
    seats.Trails = {
      Engine,
      application: {
        ...app,
        paths: () => ({ get: () => ({ existent: () => [] }) }),
        railties: () => [new Engine(), new Addons()],
        routes: () => ({ ...app.routes(), mountedHelpers: () => Mounted }),
      },
    };

    await buildViews({ cwd });

    const augmentation = fs.readFileSync(
      path.join(cwd, ".trails/routes-augmentation.d.ts"),
      "utf8",
    );
    const interfaces = Object.fromEntries(
      [
        ...augmentation
          .replace(/(actionmailer" \{\n\s*interface )Base/u, "$1MailerBase")
          .matchAll(/interface (\w+)[^{]*\{\n(.*?)\n\s*\}/gsu),
      ].map((m) => [m[1], m[2]]),
    );
    expect(Object.keys(interfaces)).toEqual([
      "Base",
      "API",
      "MailerBase",
      "IntegrationTest",
      "SystemTestCase",
      "BaseController",
      "ChildController",
      "HostedController",
      "IncludedController",
      "MergedController",
      "PlansController",
      "PlanMailer",
      "PlansControllerTest",
      "ImportedTest",
      "ScopedTest",
      "UrlHelpersIncluded",
    ]);
    expect(interfaces.BaseController).toMatch(/^\s*plansPath\(.*\n\s*plansUrl\(/u);
    expect(interfaces.BaseController.match(/\w+(?=: never;)/gu)).toEqual([
      "auditsPath",
      "auditsUrl",
    ]);
    expect(interfaces.ChildController).not.toContain("never");
    expect(interfaces.HostedController).not.toContain("never");
    for (const name of ["IncludedController", "MergedController"]) {
      expect(interfaces[name].match(/\w+(?=: never;)/gu)).toEqual(["auditsPath", "auditsUrl"]);
    }
    expect(interfaces.IncludedController).toContain(
      'rootPath: () => import("../engine/app/controllers/concerns/rooted.js").Root;',
    );
    expect(interfaces.UrlHelpersIncluded).toMatch(
      /^\s*"\.\.\/test\/support\/plans-test-case\.js#PrivateTest": \{ plansPath\(.*addonsPath\(.*\};\n?\s*$/u,
    );
    expect(interfaces.Base).toMatch(/^\s*auditsPath\(/mu);
    expect(interfaces.Base).not.toMatch(/^\s*plansUrl\(/mu);
    expect(interfaces.Base).toMatch(/readonly bukkits: .*\{ plansPath\(/u);
    expect(interfaces.PlansController).toMatch(/^\s*plansPath\(.*\n\s*plansUrl\(/u);
    expect(interfaces.PlanMailer.trim()).toBe(
      "plansUrl(...args: unknown[]): string;\n    auditsUrl: never;",
    );
    expect(interfaces.MailerBase).not.toMatch(/^\s*auditsPath\(/mu);
    expect(interfaces.MailerBase).toMatch(/readonly bukkits: /u);
    expect(augmentation).toContain('"../engine/app/controllers/bukkits/plans-controller.js"');

    write(
      "node_modules/@blazetrails/actionpack/package.json",
      '{ "name": "@blazetrails/actionpack", "types": "index.d.ts" }',
    );
    write(
      "node_modules/@blazetrails/actionpack/index.d.ts",
      "export declare namespace ActionController { class Base {} class API {} }",
    );
    const controllers = ["included", "merged"].map((name) =>
      path.join(cwd, `engine/app/controllers/bukkits/${name}-controller.ts`),
    );
    const program = ts.createProgram(
      [...controllers, path.join(cwd, ".trails/routes-augmentation.d.ts")],
      {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        types: [],
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ESNext,
      },
    );
    expect(
      controllers.flatMap((file) =>
        ts
          .getPreEmitDiagnostics(program, program.getSourceFile(file))
          .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
      ),
    ).toEqual(["This expression is not callable.\n  Type 'never' has no call signatures."]);

    const shim = (rel: string) =>
      fs.readFileSync(path.join(cwd, ".trails/views", `${rel}.html.tse.ts`), "utf8");
    for (const rel of ["bukkits/plans/index", "layouts/bukkits/application"]) {
      expect(shim(rel)).toContain(
        "{ plansPath(...args: unknown[]): string; plansUrl(...args: unknown[]): string; readonly bukkits",
      );
    }
    expect(shim("bukkits/plan-mailer/notice")).toContain(
      "{ plansUrl(...args: unknown[]): string; readonly bukkits",
    );
    expect(shim("audits/show")).toContain(
      "plansPath(...args: unknown[]): string; readonly bukkits",
    );
  });
});
