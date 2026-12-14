import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Methods } from "@blazetrails/rack-test";
import { include } from "@blazetrails/ruby-compat/include";
import { Application } from "../../lib/application.js";
import { Trails } from "../../lib/trails.js";
import type { Bukkit, Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
interface ApplicationRoutingTest extends Generation {
  get(path: string, params?: unknown, env?: Record<string, unknown>): Promise<unknown>;
  lastResponse(): { status: number; body: string };
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class ApplicationRoutingTest extends TestCase {}
include(ApplicationRoutingTest, Isolation);
include(ApplicationRoutingTest, Methods);
registerSpecType(/^ApplicationRoutingTest$/, ApplicationRoutingTest);

const engineSource = (mod: string, body = ""): string => `
import { Engine as TrailsEngine } from "@blazetrails/trailties";
import { constSet, TopLevel } from "@blazetrails/ruby-compat";
export const ${mod} = { name: "${mod}" };
constSet(TopLevel, "${mod}", ${mod});
export class Engine extends TrailsEngine {}
constSet(${mod}, "Engine", Engine);
TrailsEngine.register(Engine, import.meta.dirname);
${body}
`;

const engineRoutes = (mod: string, body: string): string => `
import { constGet, TopLevel } from "@blazetrails/ruby-compat";
constGet(TopLevel, "${mod}::Engine").routes().draw(function () {
${body}
});
`;

const controllerSource = (name: string, actions: Record<string, string>): string => `
import { constGet, TopLevel } from "@blazetrails/ruby-compat";
import { ActionController } from "@blazetrails/actionpack";
export class ${name} extends ActionController.Base {
${Object.entries(actions)
  .map(([action, body]) => `  async ${action}() {\n    ${body}\n  }\n`)
  .join("\n")}}
`;

describe("ApplicationRoutingTest", { timeout: 240_000 }, () => {
  let t: ApplicationRoutingTest;
  let simplePlugin: Bukkit;
  let plugin: Bukkit;
  let metricsPlugin: Bukkit;
  beforeEach(async () => {
    t = new ApplicationRoutingTest("test");
    await t.buildApp();
    await t.addToConfig(`this.config.actionDispatch.showExceptions = "none";`);
    simplePlugin = await t.engine("weblog");
    plugin = await t.engine("blog");
    metricsPlugin = await t.engine("metrics");
    await t.appFile(
      "config/routes.ts",
      `
import { Trails } from "@blazetrails/trailties";
import { constGet, TopLevel } from "@blazetrails/ruby-compat";
Trails.application.routes().draw(function () {
  this.mount(constGet(TopLevel, "Weblog::Engine"), { at: "/", as: "weblog" });
  this.resources("posts");
  this.get("/engine_route", { to: "application_generating#engineRoute" });
  this.get("/engine_route_in_view", { to: "application_generating#engineRouteInView" });
  this.get("/weblog_engine_route", { to: "application_generating#weblogEngineRoute" });
  this.get("/weblog_through_metric_engine_route", { to: "application_generating#weblogThroughMetricEngineRoute" });
  this.get("/weblog_engine_route_in_view", { to: "application_generating#weblogEngineRouteInView" });
  this.get("/url_for_engine_route", { to: "application_generating#urlForEngineRoute" });
  this.get("/polymorphic_route", { to: "application_generating#polymorphicRoute" });
  this.get("/application_polymorphic_path", { to: "application_generating#applicationPolymorphicPath" });
  this.scope("/:user", { user: "anonymous" }, function () {
    this.mount(constGet(TopLevel, "Blog::Engine"), { at: "/blog" });
  });
  this.mount(constGet(TopLevel, "Metrics::Engine"), { at: "/metrics" });
  this.root({ to: "main#index" });
});
`,
    );
    await simplePlugin.write("lib/weblog.ts", engineSource("Weblog"));
    await simplePlugin.write(
      "config/routes.ts",
      engineRoutes(
        "Weblog",
        `  this.get("/weblog", { to: "weblogs#index", as: "weblogs" });
  this.get("/generate_weblog_route", { to: "weblogs#generateWeblogRoute", as: "weblog_generate_weblog_route" });`,
      ),
    );
    await simplePlugin.write(
      "app/controllers/weblogs-controller.ts",
      controllerSource("WeblogsController", {
        index: `await this.render({ plain: this.request.url() });`,
        generateWeblogRoute: `await this.render({ plain: this.weblog.weblogsPath() });`,
      }),
    );
    await metricsPlugin.write(
      "lib/metrics.ts",
      engineSource("Metrics", "Engine.isolateNamespace(Metrics);"),
    );
    await metricsPlugin.write(
      "config/routes.ts",
      engineRoutes(
        "Metrics",
        `  this.get("/generate_blog_route", { to: "generating#generateBlogRoute" });
  this.get("/generate_blog_route_in_view", { to: "generating#generateBlogRouteInView" });`,
      ),
    );
    await metricsPlugin.write(
      "app/controllers/metrics/generating-controller.ts",
      controllerSource("GeneratingController", {
        generateBlogRoute: `await this.render({ plain: this.blog.postPath(1) });`,
        generateBlogRouteInView: `await this.render({ inline: "<%= this.blog.postPath(1) -%>" });`,
      }),
    );
    await plugin.write(
      "app/models/blog/post.ts",
      `
import { Model } from "@blazetrails/activemodel";
export class Post extends Model {
  get id() { return 44; }
  isPersisted() { return true; }
}
`,
    );
    await plugin.write("lib/blog.ts", engineSource("Blog", "Engine.isolateNamespace(Blog);"));
    await plugin.write(
      "config/routes.ts",
      engineRoutes(
        "Blog",
        `  this.resources("posts");
  this.get("/different_context", { to: "posts#differentContext" });
  this.get("/generate_application_route", { to: "posts#generateApplicationRoute" });
  this.get("/application_route_in_view", { to: "posts#applicationRouteInView" });
  this.get("/engine_polymorphic_path", { to: "posts#enginePolymorphicPath" });
  this.get("/engine_asset_path", { to: "posts#engineAssetPath" });
  this.get("/file_field_with_direct_upload_path", { to: "posts#fileFieldWithDirectUploadPath" });`,
      ),
    );
    await plugin.write(
      "app/controllers/blog/posts-controller.ts",
      controllerSource("PostsController", {
        index: `await this.render({ plain: this.blog.postPath(1) });`,
        differentContext: `await this.render({ plain: this.blog.postPath(1, { user: "ada" }) });`,
        generateApplicationRoute: `const path = this.mainApp.urlFor({ controller: "/main", action: "index", onlyPath: true });
    await this.render({ plain: path });`,
        applicationRouteInView: `await this.render({ inline: "<%= this.mainApp.rootPath() %>" });`,
        enginePolymorphicPath: `await this.render({ plain: this.polymorphicPath(new (constGet(TopLevel, "Blog::Post"))()) });`,
        engineAssetPath: `await this.render({ inline: "<%= this.assetPath('images/foo.png', { skipPipeline: true }) %>" });`,
        fileFieldWithDirectUploadPath: `await this.render({ inline: "<%= this.fileFieldTag('image', { directUpload: true }) %>" });`,
      }),
    );
    await t.appFile(
      "app/controllers/application-generating-controller.ts",
      controllerSource("ApplicationGeneratingController", {
        engineRoute: `await this.render({ plain: this.blog.postsPath() });`,
        engineRouteInView: `await this.render({ inline: "<%= this.blog.postsPath() %>" });`,
        weblogEngineRoute: `await this.render({ plain: this.weblog.weblogsPath() });`,
        weblogThroughMetricEngineRoute: `this.weblog.weblogsPath();
    const { rbObjRespondTo } = await import("@blazetrails/ruby-compat");
    await this.render({ plain: rbObjRespondTo(this.metrics, "weblogsPath") });`,
        weblogEngineRouteInView: `await this.render({ inline: "<%= this.weblog.weblogsPath() %>" });`,
        urlForEngineRoute: `await this.render({ plain: this.blog.urlFor({ controller: "blog/posts", action: "index", user: "john", onlyPath: true }) });`,
        polymorphicRoute: `await this.render({ plain: this.polymorphicUrl([this.blog, new (constGet(TopLevel, "Blog::Post"))()]) });`,
        applicationPolymorphicPath: `await this.render({ plain: this.polymorphicPath(new (constGet(TopLevel, "Blog::Post"))()) });`,
      }),
    );
    await t.bootTrails();
  });

  afterEach(async () => {
    await t.teardownApp();
    Trails.application = null;
    Application.appClass = null;
  });

  const foo = { SCRIPT_NAME: "/foo" };

  async function assertBody(path: string, body: string, env = {}): Promise<void> {
    await t.get(path, {}, env);
    expect(t.lastResponse().body).toBe(body);
  }

  it("routes generation in engine and application", async () => {
    await assertBody("/john/blog/posts", "/john/blog/posts/1");
    await assertBody("/john/blog/different_context", "/ada/blog/posts/1");
    await assertBody("/john/blog/posts", "/foo/john/blog/posts/1", foo);
    await assertBody("/engine_route", "/anonymous/blog/posts");
    await assertBody("/engine_route_in_view", "/anonymous/blog/posts");
    await assertBody("/url_for_engine_route", "/john/blog/posts");
    await assertBody("/engine_route", "/foo/anonymous/blog/posts", foo);
    await assertBody("/url_for_engine_route", "/foo/john/blog/posts", foo);
    await assertBody("/someone/blog/generate_application_route", "/");
    await assertBody("/someone/blog/application_route_in_view", "/");
    await assertBody("/metrics/generate_blog_route", "/anonymous/blog/posts/1");
    await assertBody("/metrics/generate_blog_route_in_view", "/anonymous/blog/posts/1");
    await assertBody("/metrics/generate_blog_route", "/foo/anonymous/blog/posts/1", foo);
    await assertBody("/metrics/generate_blog_route_in_view", "/foo/anonymous/blog/posts/1", foo);
    await assertBody("/someone/blog/generate_application_route", "/foo/", foo);
    await assertBody("/polymorphic_route", "http://example.org/anonymous/blog/posts/44");
    await assertBody("/someone/blog/engine_polymorphic_path", "/someone/blog/posts/44");
    await assertBody("/application_polymorphic_path", "/posts/44");
    await assertBody("/someone/blog/engine_asset_path", "/images/foo.png");
    await assertBody(
      "/someone/blog/file_field_with_direct_upload_path",
      '<input type="file" name="image" id="image" data-direct-upload-url="http://example.org/trails/active_storage/direct_uploads" />',
    );
    await assertBody("/generate_weblog_route", "/weblog");
    await assertBody("/generate_weblog_route", "/1234/weblog", { SCRIPT_NAME: "/1234" });
  });

  it("route path for controller action when engine is mounted at root", async () => {
    await assertBody("/weblog_engine_route", "/weblog");
    await assertBody("/weblog_engine_route_in_view", "/weblog");
  });

  it("route helpers from weblog are not accessible through metrics engine", async () => {
    await assertBody("/weblog_through_metric_engine_route", "false");
  });
});
