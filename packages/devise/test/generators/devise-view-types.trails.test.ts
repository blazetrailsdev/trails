import { spawnSync } from "node:child_process";
import { buildViews } from "@blazetrails/trails-tsc";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { constSet } from "@blazetrails/ruby-compat/include";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ControllersGenerator } from "../../lib/generators/devise/controllers-generator.js";
import { ViewsGenerator } from "../../lib/generators/devise/views-generator.js";
import { Devise } from "../../lib/index.js";

const PACKAGE = File.expandPath("../..", import.meta.dirname);
const VIEW = "app/views/devise/registrations/edit.html.tse";

class ViewsGeneratorTest extends TestCase {}
ViewsGeneratorTest.tests(ViewsGenerator);
class ControllersGeneratorTest extends TestCase {}
ControllersGeneratorTest.tests(ControllersGenerator);

beforeAll(async () => {
  for (const generator of ["views", "controllers"]) {
    await loadIseqEval(
      File.expandPath(`../../lib/generators/devise/${generator}-generator.ts`, import.meta.dirname),
    );
  }
});

describe("the generated devise views", () => {
  let app: string;

  const write = (rel: string, body: string) => {
    FileUtils.mkdirP(File.dirname(File.join(app, rel)));
    File.write(File.join(app, rel), body);
  };
  const generate = async (args: string[] = []) => {
    ViewsGeneratorTest.destination(app);
    await new ViewsGeneratorTest("generates").runGenerator(args);
  };
  const generateControllers = async (scope: string) => {
    const klass = ControllersGeneratorTest;
    klass.destination(app);
    await new klass("generates").runGenerator([scope]);
  };
  const typeErrors = async () => {
    await buildViews({ cwd: app, types: true });
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", app, "--pretty", "false"], {
      cwd: PACKAGE,
      encoding: "utf8",
    });
    return tsc.stdout;
  };
  const deviseFor = (...names: string[]) => {
    for (const model of ["User", "Admin"]) constSet(TopLevel, model, class {});
    for (const name of names) Devise.addMapping(name, {});
    const files = {
      [File.join(app, "app/models/user.ts")]: "User",
      [File.join(app, "app/models/admin.ts")]: "Admin",
    };
    Trails.application = {
      config: { root: app },
      isInitialized: () => true,
      reloadRoutesUnlessLoaded: async () => true,
      routes: () => ({
        namedRoutes: { helperNames: () => [] },
        mountedHelpers: () => class {},
      }),
      railties: () => [],
      autoloaders: { main: { allExpectedCpaths: async () => files } },
    } as never;
    for (const model of ["User", "Admin"]) {
      write(
        `app/models/${model.toLowerCase()}.ts`,
        `import { Base } from "@blazetrails/activerecord";\nexport class ${model} extends Base {\n  declare ${model.toLowerCase()}Name: string;\n}\n`,
      );
    }
  };

  beforeEach(() => {
    app = Dir.mktmpdir("devise-views", FileUtils.mkdirP(File.join(PACKAGE, "tmp"))[0]);
    write("package.json", '{ "type": "module" }');
    write("lib/devise.ts", 'import "@blazetrails/devise";\n');
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          lib: ["ES2022", "ESNext.Temporal"],
          module: "Node16",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          allowArbitraryExtensions: true,
          rewriteRelativeImportExtensions: true,
          types: ["node"],
        },
        include: ["lib", "app", ".trails/**/*"],
      }),
    );
    FileUtils.mkdirP(File.join(app, "node_modules/@blazetrails"));
    FileUtils.lnS(PACKAGE, File.join(app, "node_modules/@blazetrails/devise"));
  });

  afterEach(() => {
    for (const name of Object.keys(Devise.mappings)) delete Devise.mappings[name];
    for (const model of ["User", "Admin"]) Reflect.deleteProperty(TopLevel, model);
    Trails.application = null;
    FileUtils.rmRf(app);
  });

  it("type-check in an app that declares nothing for them", { timeout: 240_000 }, async () => {
    await generate();
    expect(File.isExist(File.join(app, VIEW))).toBe(true);
    expect(await typeErrors()).toBe("");

    const view = File.read(File.join(app, VIEW));
    File.write(File.join(app, VIEW), `${view}<%= this.noSuchHelper %>\n`);
    expect(await typeErrors()).toMatch(/noSuchHelper/);
  });

  it("type-check when copied to a mapping's scope", { timeout: 240_000 }, async () => {
    deviseFor("users");
    await generate(["users"]);
    expect(File.isExist(File.join(app, "app/views/users/sessions/new.html.tse"))).toBe(true);
    expect(File.isExist(File.join(app, "app/views/devise"))).toBe(false);
    expect(await typeErrors()).toBe("");
  });

  it(
    "type-check with the controllers generated for a mapping's scope",
    { timeout: 240_000 },
    async () => {
      deviseFor("users");
      await generate(["users"]);
      await generateControllers("users");
      const sessions = File.join(app, "app/controllers/users/sessions-controller.ts");
      File.write(
        sessions,
        File.read(sessions).replace(
          "DeviseSessionsController {",
          `DeviseSessionsController {
  protected override deviseMapping() { return super.deviseMapping(); }
  protected override resource() { return super.resource(); }`,
        ),
      );
      write(
        "app/views/users/omniauth-callbacks/failure.html.tse",
        "<%= this.resource().email %><%= this.resourceName() %><%= this.deviseMapping().name %>\n",
      );
      expect(File.isExist(File.join(app, "app/controllers/users/sessions-controller.ts"))).toBe(
        true,
      );
      expect(await typeErrors()).toBe("");

      write(
        "app/views/users/sessions/new.html.tse",
        "<% const wrong: number = this.resource().email; %><%= wrong %><%= this.noSuchHelper %>\n",
      );
      write(
        "app/views/users/passwords/new.html.tse",
        "<% const wrong: number = this.resource(); %><%= wrong %>\n",
      );
      const passwords = File.join(app, "app/controllers/users/passwords-controller.ts");
      File.write(
        passwords,
        `import { User } from "../../models/user.js";\n${File.read(passwords).replace(
          "DevisePasswordsController {",
          "DevisePasswordsController {\n  protected override resource(): User { return new User(); }",
        )}`,
      );
      const errors = await typeErrors();
      expect(errors).toContain("Type 'string' is not assignable to type 'number'");
      expect(errors).toContain("noSuchHelper");
      expect(errors).toContain("Type 'User' is not assignable to type 'number'");
    },
  );

  it(
    "infer a controller method that returns a generated helper",
    { timeout: 240_000 },
    async () => {
      deviseFor("users", "admins");
      write(
        "app/controllers/blogs-controller.ts",
        `import { ActionController } from "@blazetrails/actionpack";
export class BlogsController extends ActionController.Base {
  static {
    this.deviseGroup("blogger", { contains: ["user", "admin"] });
    this.helperMethod("viewer");
  }
  viewer() {
    return this.currentUser();
  }
}
`,
      );
      write(
        "app/controllers/drafts-controller.ts",
        `import { BlogsController } from "./blogs-controller.js";
export class DraftsController extends BlogsController {
  override async currentBlogger() {
    return super.currentBlogger("admin");
  }
}
`,
      );
      write(
        "app/views/blogs/show.html.tse",
        "<% const wrong: number = await this.viewer(); %><%= wrong %>\n",
      );
      write(
        "app/views/drafts/show.html.tse",
        "<% const wrong: number = await this.currentBlogger(); %><%= wrong %>\n",
      );
      const errors = (await typeErrors()).replace("User | Admin", "Admin | User");
      expect(errors).toMatch(
        /views\/blogs\/show\.html\.tse\.ts.*Type 'User \| null' is not assignable to type 'number'/u,
      );
      expect(errors).toMatch(
        /views\/drafts\/show\.html\.tse\.ts.*Type 'Admin \| User \| null' is not assignable to type 'number'/u,
      );
      expect(errors).not.toContain("app/controllers/");
    },
  );

  it(
    "type a devise_group's helpers on its controller and views",
    { timeout: 240_000 },
    async () => {
      deviseFor("users", "admins");
      write(
        "app/controllers/application-controller.ts",
        `import { ActionController } from "@blazetrails/actionpack";
export class ApplicationController extends ActionController.Base {}
`,
      );
      write(
        "app/controllers/blogs-controller.ts",
        `import { ApplicationController } from "./application-controller.js";
export class BlogsController extends ApplicationController {
  static {
    this.deviseGroup("blogger", { contains: ["user", "admin"] });
  }
  async show() {
    await this.authenticateBloggerBang("admin", { force: true });
    const signedIn: boolean = await this.isBloggerSignedIn();
    const blogger = await this.currentBlogger("admin");
    const names = (await this.currentBloggers()).map((b) => ("userName" in b ? b.userName : b.adminName));
    const wrong: number = blogger;
    return [signedIn, names, wrong];
  }
}
`,
      );
      write(
        "app/controllers/concerns/editing.ts",
        `import type { ActionController } from "@blazetrails/actionpack";
export const Editing = {
  included(base: typeof ActionController.Base) {
    base.deviseGroup("editor", { contains: ["admin"] });
  },
};
`,
      );
      write(
        "app/controllers/posts-controller.ts",
        `import { include } from "@blazetrails/ruby-compat/include";
import { BlogsController } from "./blogs-controller.js";
import { Editing } from "./concerns/editing.js";
export class PostsController extends BlogsController {
  static {
    include(this, Editing);
    this.deviseGroup("editor", { contains: ["user"] });
  }
  async edit() {
    const editor: string = await this.currentEditor();
    return [await this.isBloggerSignedIn(), editor];
  }
}
`,
      );
      write(
        "app/controllers/pages-controller.ts",
        `import { ApplicationController } from "./application-controller.js";
export class PagesController extends ApplicationController {
  async show() {
    return this.currentBlogger();
  }
}
`,
      );
      const view = `<% const blogger = await this.currentBlogger(); const signedIn: boolean = await this.isBloggerSignedIn(); %>
<% const count: number = (await this.currentBloggers()).length; const wrong: number = blogger; %>
<%= signedIn %><%= count %><%= wrong %>
`;
      write("app/views/layouts/application.html.tse", "<%= await this.currentBlogger() %>\n");
      write("app/views/blogs/show.html.tse", view);
      write("app/views/posts/show.html.tse", view);
      write("app/views/pages/show.html.tse", "<%= await this.currentBlogger() %>\n");

      write(
        "app/controllers/drafts-controller.ts",
        `import type { Admin } from "../models/admin.js";
import { BlogsController } from "./blogs-controller.js";
export class DraftsController extends BlogsController {
  override async currentBlogger(): Promise<Admin> {
    return (await super.currentBlogger("admin")) as Admin;
  }
}
`,
      );
      write("app/views/drafts/show.html.tse", "<%= (await this.currentBlogger()).adminName %>\n");
      write(
        "app/controllers/magazines-controller.ts",
        `import { include } from "@blazetrails/ruby-compat/include";
import { ApplicationController } from "./application-controller.js";
import { Editing } from "./concerns/editing.js";
export class MagazinesController extends ApplicationController {
  static {
    this.deviseGroup("editor", { contains: ["user"] });
    include(this, Editing);
  }
  async show() {
    return (await this.currentEditor())!.adminName;
  }
}
`,
      );
      write(
        "app/controllers/zines-controller.ts",
        `import { include } from "@blazetrails/ruby-compat/include";
import { Editing } from "./concerns/editing.js";
import { MagazinesController } from "./magazines-controller.js";
export class ZinesController extends MagazinesController {
  static {
    include(this, Editing);
  }
}
`,
      );
      write("app/views/posts/index.html.tse", "<%= (await this.currentEditor())!.userName %>\n");
      write(
        "lib/base-controller.ts",
        `import { ActionController } from "@blazetrails/actionpack";
export class BaseController extends ActionController.API {
  static {
    this.deviseGroup("reader", { contains: ["user"] });
  }
}
`,
      );
      write(
        "app/controllers/feeds-controller.ts",
        `import { BaseController } from "../../lib/base-controller.js";
export class FeedsController extends BaseController {
  static {
    this.deviseGroup("author", { contains: ["admin"] });
  }
  async show() {
    return (await this.currentReader())!.userName;
  }
  currentAuthor(): string {
    return "replaced by devise_group";
  }
}
`,
      );

      const errors = (await typeErrors())
        .split("\n")
        .filter((line) => line.includes("error TS"))
        .map((line) =>
          line
            .replace(/^.*?((?:app|views)\/[^(]*)\([^)]*\): error /u, "$1 ")
            .replace("User | Admin", "Admin | User"),
        );
      expect(errors.sort()).toEqual([
        "app/controllers/blogs-controller.ts TS2322: Type 'Admin | User | null' is not assignable to type 'number'.",
        "app/controllers/feeds-controller.ts TS2300: Duplicate identifier 'currentAuthor'.",
        expect.stringMatching(
          /^app\/controllers\/pages-controller\.ts TS2339: .*'currentBlogger'/u,
        ),
        "app/controllers/posts-controller.ts TS2322: Type 'User | null' is not assignable to type 'string'.",
        "views/blogs/show.html.tse.ts TS2322: Type 'Admin | User | null' is not assignable to type 'number'.",
        "views/layouts/application.html.tse.ts TS2722: Cannot invoke an object which is possibly 'undefined'.",
        expect.stringMatching(/^views\/pages\/show\.html\.tse\.ts TS2339: .*'currentBlogger'/u),
        "views/posts/show.html.tse.ts TS2322: Type 'Admin | User | null' is not assignable to type 'number'.",
      ]);
    },
  );
});
