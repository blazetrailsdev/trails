import { afterAll, describe, expect, it } from "vitest";
import { ExceptionWrapper, RouteSet } from "@blazetrails/actionpack";
import { ActionMailer } from "@blazetrails/actionmailer/namespaces";
import { ActiveJob } from "@blazetrails/activejob";
import { ActionCable } from "@blazetrails/actioncable";
import { Base as Connection } from "@blazetrails/actioncable/connection/base";
import { Subscriptions } from "@blazetrails/actioncable/connection/subscriptions";
import type { Base as Server } from "@blazetrails/actioncable/server/base";
import { TestServer } from "@blazetrails/actioncable/test/support/stubs/test-server";
import { ActiveSupportJSON, constantize, safeConstantize } from "@blazetrails/activesupport";
import { MockRequest } from "@blazetrails/rack";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { TestDatabases } from "@blazetrails/activerecord/test-databases";
import type { FixtureSetAccessor } from "@blazetrails/activerecord/test-fixtures";
import { QueryAssertions } from "@blazetrails/activerecord/testing/query-assertions";
import {
  classModule,
  include,
  includedModules,
  rbCallSuper,
  constSet,
} from "@blazetrails/ruby-compat/include";
import { rbModName, TopLevel } from "@blazetrails/ruby-compat/object";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "../lib/trails.js";

const previousEnv = env.TRAILS_ENV;
const previousUrl = env.DATABASE_URL;
setEnv("DATABASE_URL", `sqlite3:${Dir.mktmpdir("boot-app-")}/test.sqlite3`);
await import("./fixtures/boot-app/config/application.js");

class EngineTestHelper {
  static readonly [classModule] = true;

  beforeSetup(): unknown {
    return rbCallSuper(this, EngineTestHelper.prototype.beforeSetup);
  }
}
include(TestCase, EngineTestHelper);
await import("./fixtures/boot-app/test/test-helper.js");

const appBeforeSetups: string[] = [];
const AppTestHelper = {
  beforeSetup(this: object): unknown {
    appBeforeSetups.push(this.constructor.name);
    return rbCallSuper(this, AppTestHelper.beforeSetup);
  },
};
include(TestCase, AppTestHelper);
const { TestCase: ControllerTestCase, IntegrationTest } =
  await import("@blazetrails/actionpack/testing");
await import("@blazetrails/activejob/test-case");
await import("@blazetrails/actionmailer/test-case");

class BootAppIntegrationTest extends IntegrationTest {
  declare "@post": { title: string };
  declare posts: FixtureSetAccessor<{ title: string }>;

  static {
    this.setup(async function (this: BootAppIntegrationTest) {
      this["@post"] = await this.posts("welcome");
    });
  }
}
constSet(TopLevel, "BootAppIntegrationTest", BootAppIntegrationTest);

type FixtureHost = { fixturePaths: string[]; fileFixturePath?: string; fixtures?: unknown };

describe("test_help wires a booted app into the test case classes", () => {
  const root = new URL("./fixtures/boot-app", import.meta.url).pathname;
  afterAll(() => {
    setEnv("TRAILS_ENV", previousEnv);
    setEnv("DATABASE_URL", previousUrl);
    Trails.application = null;
    Trails.appClass = null;
  });

  it("includes TestFixtures into ActiveSupport::TestCase with the app's fixture paths", () => {
    const testCase = TestCase as unknown as FixtureHost;
    expect(typeof testCase.fixtures).toBe("function");
    expect(testCase.fixturePaths).toContain(`${root}/test/fixtures/`);
    expect(testCase.fileFixturePath).toBe(`${root}/test/fixtures/files`);
  });

  it("includes TestDatabases and QueryAssertions into ActiveSupport::TestCase (test_help.rb:17,19)", () => {
    const modules = includedModules(TestCase);
    expect(modules).toContain(TestDatabases);
    expect(modules).toContain(QueryAssertions);
    expect(typeof (TestCase.prototype as { assertQueriesCount?: unknown }).assertQueriesCount).toBe(
      "function",
    );
  });

  it.each(["ActiveJob", "ActionMailer"] as const)(
    "loads the app's fixtures from %s::TestCase's before_setup (test_help.rb:19)",
    async (framework) => {
      class FixtureTest extends ({ ActiveJob, ActionMailer }[framework]
        .TestCase as typeof TestCase) {
        test(): void {}
      }
      const testCase = new FixtureTest("test") as unknown as {
        posts: FixtureSetAccessor<{ title: string }>;
        beforeSetup(): Promise<void>;
        afterTeardown(): Promise<void>;
      };
      await testCase.beforeSetup();
      try {
        expect((await testCase.posts("welcome")).title).toBe("Welcome to Trails");
      } finally {
        await testCase.afterTeardown();
      }
    },
  );

  it.each(["ActiveJob", "ActionMailer"] as const)(
    "runs a before_setup the app's test_helper includes after test_help in %s::TestCase",
    async (framework) => {
      class LateIncludeTest extends ({ ActiveJob, ActionMailer }[framework]
        .TestCase as typeof TestCase) {
        test(): void {}
      }
      const testCase = new LateIncludeTest("test");
      appBeforeSetups.length = 0;
      await testCase.beforeSetup();
      await testCase.afterTeardown();
      expect(appBeforeSetups).toEqual(["LateIncludeTest"]);
    },
  );

  it("includes the mailer test modules into an IntegrationTest loaded after boot (railtie.rb:65-68)", () => {
    const modules = includedModules(IntegrationTest);
    expect(modules).toContain(ActionMailer.TestHelper);
    expect(modules).toContain(ActionMailer.TestCase.ClearTestDeliveries);
  });

  it("shares ActiveSupport::TestCase's fixture paths with IntegrationTest", () => {
    const integrationTest = IntegrationTest as unknown as FixtureHost;
    expect(integrationTest.fixturePaths).toContain(`${root}/test/fixtures/`);
  });

  it("makes IntegrationTest an ActiveSupport::TestCase (integration.rb:651)", () => {
    expect(IntegrationTest.prototype instanceof TestCase).toBe(true);
  });

  describe("BootAppIntegrationTest", () => {
    it("points IntegrationTest and ActionController::TestCase at the application's routes", async ({
      testCase,
      task,
    }) => {
      const session = testCase as BootAppIntegrationTest;
      expect(session.routes).toBe(Trails.application!.routes());

      const controllerTest = new ControllerTestCase(task.name) as unknown as {
        routes?: unknown;
        beforeSetup(): void;
      };
      controllerTest.beforeSetup();
      expect(controllerTest.routes).toBe(Trails.application!.routes());
    });

    it("reads the booted application's routes through app.routes() in _routes", ({ testCase }) => {
      const session = testCase as BootAppIntegrationTest;
      session.routes = new RouteSet();
      expect(session.app).toBe(Trails.application);
      expect(session._routes).toBe(Trails.application!.routes()._routes);
    });

    it("seats with_routing's route set on the booted application's @routes", async ({
      testCase,
    }) => {
      const session = testCase as BootAppIntegrationTest;
      const original = Trails.application!.routes();
      await session.withRouting((routes: RouteSet) => {
        expect(Trails.application!.routes()).toBe(routes);
      });
      expect(Trails.application!.routes()).toBe(original);
    });

    it("runs the test class's setup against its fixtures and url helpers", async ({ testCase }) => {
      const session = testCase as BootAppIntegrationTest & { postsUrl(): string };
      expect(session["@post"].title).toBe("Welcome to Trails");
      expect(session.postsUrl()).toBe("http://www.example.com/posts");
    });

    it("routes an integration request through the app's config/routes.ts", async ({ testCase }) => {
      const session = testCase as BootAppIntegrationTest;
      await session.get("/posts/show");
      expect(session.response.status).toBe(200);
      expect(session.response.body).toContain("<p>Hello from TSE</p>");
    });
  });

  // PERMANENT-SKIP: a method a class defines itself is not overwritten by a later include's copy (docs/porting/modules.md, "A module's `initialize` is inlined into the constructor (`@inlinedFrom`)": a module included by an open set of classes binds `super` at include time).
  it.skip("reaches a module included onto ActionController::TestCase after test_help loads", async ({
    task,
  }) => {
    const ran: string[] = [];
    const Included = {
      beforeSetup(this: object) {
        ran.push("included");
        return rbCallSuper(this, Included.beforeSetup);
      },
    };
    include(ControllerTestCase, Included);
    const controllerTest = new ControllerTestCase(task.name);
    await controllerTest.beforeSetup();
    expect(ran).toEqual(["included"]);
    expect(controllerTest.routes).toBe(Trails.application!.routes());
  });

  it("renders a view through ActionController::TestCase", async ({ task }) => {
    const { PostsController } =
      await import("./fixtures/boot-app/app/controllers/posts-controller.js");
    const controllerTest = new ControllerTestCase(task.name);
    controllerTest.controller = new PostsController();
    await controllerTest.beforeSetup();
    await controllerTest.get("show");
    expect(controllerTest.response.status).toBe(200);
    expect(controllerTest.response.body).toContain("<p>Hello from TSE</p>");
  });

  it("renders a view calling a named route helper through ActionController::TestCase", async ({
    task,
  }) => {
    const { PostsController } =
      await import("./fixtures/boot-app/app/controllers/posts-controller.js");
    const controllerTest = new ControllerTestCase(task.name);
    controllerTest.controller = new PostsController();
    await controllerTest.beforeSetup();
    await controllerTest.get("nav");
    expect(controllerTest.response.status).toBe(200);
    expect(controllerTest.response.body).toContain('<a href="/posts">Posts</a>');
    expect(controllerTest.response.body).toContain('action="/posts"');
  });

  it("registers the trailties' rescue_responses on ExceptionWrapper", () => {
    expect(ExceptionWrapper.statusCodeForException("ActiveRecord::RecordNotFound")).toBe(404);
  });

  it("refuses a tokenless POST with 422 once forgery protection is allowed", async ({ task }) => {
    const { ApplicationController } =
      await import("./fixtures/boot-app/app/controllers/application-controller.js");
    const { Post } = await import("./fixtures/boot-app/app/models/post.js");
    const previous = ApplicationController.allowForgeryProtection;
    ApplicationController.allowForgeryProtection = true;
    try {
      const session = new IntegrationTest(task.name) as unknown as BootAppIntegrationTest;
      await session.beforeSetup();
      await session.post("/posts", { params: { post: { title: "Forged" } } });
      expect(session.response.status).toBe(422);
      expect(await Post.where({ title: "Forged" }).count()).toBe(0);

      await session.get("/posts/nav");
      const token = /name="authenticity_token" value="([^"]+)"/.exec(session.response.body)![1];
      await session.post("/posts", {
        params: { post: { title: "Tokened" }, authenticity_token: token },
      });
      expect(session.response.status).toBe(201);
    } finally {
      ApplicationController.allowForgeryProtection = previous;
    }
  });

  it("rolls a model test's writes back after the test", async () => {
    const { Post } = await import("./fixtures/boot-app/app/models/post.js");
    await Post.create({ title: "Rolled back" });
    expect(await Post.count()).toBe(3);
  });

  it("loads the app's test/fixtures/*.yml rows into each model test", async () => {
    const { Post } = await import("./fixtures/boot-app/app/models/post.js");
    expect(await Post.count()).toBe(2);
    expect((await Post.order("title").pluck("title")) as string[]).toEqual([
      "A second post",
      "Welcome to Trails",
    ]);
  });

  it("performs an app/jobs job through the inline adapter by its constantized job_class", async () => {
    const { WelcomeEmailJob } = await import("./fixtures/boot-app/app/jobs/welcome-email-job.js");
    const previous = ActiveJob.Base.queueAdapter;
    ActiveJob.Base.queueAdapter = "inline";
    try {
      await WelcomeEmailJob.performLater("david");
    } finally {
      ActiveJob.Base.queueAdapter = previous;
    }
    expect(WelcomeEmailJob.performed).toEqual([["david"]]);
    expect(constantize("WelcomeEmailJob")).toBe(WelcomeEmailJob);
  });

  it("registers a namespaced app/jobs job under its namespace-prefixed name", async () => {
    const { CleanupJob } = await import("./fixtures/boot-app/app/jobs/admin/cleanup-job.js");
    expect(rbModName(CleanupJob)).toBe("Admin::CleanupJob");
    expect(constantize("Admin::CleanupJob")).toBe(CleanupJob);
  });

  it("registers app/controllers controllers by their Ruby names", async () => {
    const { PostsController } =
      await import("./fixtures/boot-app/app/controllers/posts-controller.js");
    const { SessionsController } =
      await import("./fixtures/boot-app/app/controllers/admin/sessions-controller.js");
    expect(constantize("PostsController")).toBe(PostsController);
    expect(constantize("Admin::SessionsController")).toBe(SessionsController);
    expect(rbModName(SessionsController)).toBe("Admin::SessionsController");
    expect(safeConstantize("Admin::Scope")).toBeDefined();
    expect(safeConstantize("Concerns::Authentication")).toBeNull();
    expect(safeConstantize("Authentication")).toBeDefined();
  });

  it("registers a controller class over the namespace its same-named directory seats", async () => {
    const { Admin } = await import("./fixtures/boot-app/app/controllers/admin.js");
    const { SessionsController } =
      await import("./fixtures/boot-app/app/controllers/admin/sessions-controller.js");
    expect(constantize("Admin")).toBe(Admin);
    expect(rbModName(Admin)).toBe("Admin");
    expect(constantize("Admin::SessionsController")).toBe(SessionsController);
  });

  it("subscribes to app/channels channels by their Ruby names", async () => {
    const { ChatChannel } = await import("./fixtures/boot-app/app/channels/chat-channel.js");
    const { AppearancesChannel } =
      await import("./fixtures/boot-app/app/channels/chat/appearances-channel.js");
    expect(constantize("ChatChannel")).toBe(ChatChannel);
    expect(constantize("Chat::AppearancesChannel")).toBe(AppearancesChannel);
    expect(safeConstantize("Chat::Helpers")).toBeDefined();

    const connection = new Connection(new TestServer() as never, MockRequest.envFor("/cable"));
    const subscriptions = new Subscriptions(connection);
    for (const channel of ["ChatChannel", "Chat::AppearancesChannel"]) {
      const identifier = ActiveSupportJSON.encode({ channel });
      await subscriptions.executeCommand({ command: "subscribe", identifier });
    }
    expect(subscriptions.identifiers).toHaveLength(2);
  });

  it("uses app/channels/application_cable/connection as the connection class", async () => {
    const { Connection: AppConnection } =
      await import("./fixtures/boot-app/app/channels/application-cable/connection.js");
    expect(rbModName(AppConnection)).toBe("ApplicationCable::Connection");
    expect((ActionCable.server() as Server).config.connectionClass()).toBe(AppConnection);
  });

  it("skips the fixture transaction for a TestCase subclass with useTransactionalTests = false", () => {
    class NonTransactionalTest extends TestCase {
      static {
        this.useTransactionalTests = false;
      }
    }
    class TransactionalTest extends TestCase {}

    expect(NonTransactionalTest.useTransactionalTests).toBe(false);
    expect(TestCase.useTransactionalTests).toBe(true);
    type Host = { isRunInTransaction(): boolean };
    expect((new NonTransactionalTest("test_x") as unknown as Host).isRunInTransaction()).toBe(
      false,
    );
    expect((new TransactionalTest("test_x") as unknown as Host).isRunInTransaction()).toBe(true);
  });
});
