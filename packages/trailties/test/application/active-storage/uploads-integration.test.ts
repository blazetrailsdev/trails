import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Assertions } from "@blazetrails/actionview/rails-dom-testing/assertions";
import { Constants } from "@blazetrails/actionpack";
import { Base } from "@blazetrails/activerecord";
import { HTML5 } from "@blazetrails/nokogiri";
import { Methods, UploadedFile } from "@blazetrails/rack-test";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation, Rack } from "../../support/isolation/abstract-unit.js";
import "../../support/isolation/abstract-unit.js";
import { TRAILS_FRAMEWORK_ROOT } from "../../support/isolation/paths.js";

class UploadsIntegrationTest extends TestCase {
  static {
    this.fileFixturePath = `${TRAILS_FRAMEWORK_ROOT}/packages/trailties/test/fixtures/files`;
  }

  documentRootElement() {
    return HTML5.Document.parse(this.lastResponse().body);
  }
}
interface UploadsIntegrationTest
  extends Generation, Omit<Rack, "get" | "post" | "assert" | "assertEqual" | "assertMatch"> {
  get(path: string, params?: unknown, env?: Record<string, unknown>): Promise<unknown>;
  post(path: string, params?: unknown, env?: Record<string, unknown>): Promise<unknown>;
  lastResponse(): { status: number; body: string };
  assertSelect(...args: unknown[]): void;
}
include(UploadsIntegrationTest, Isolation);
include(UploadsIntegrationTest, Methods);
include(UploadsIntegrationTest, Assertions);
registerSpecType(/^UploadsIntegrationTest$/, UploadsIntegrationTest);

describe("ApplicationTests::UploadsIntegrationTest", { timeout: 300_000 }, () => {
  let t: UploadsIntegrationTest;

  beforeEach(async () => {
    t = new UploadsIntegrationTest("test");
    await t.buildApp();
  });

  afterEach(async () => {
    await Base.removeConnection();
    await t.teardownApp();
  });

  it("creating new upload", async () => {
    await t.trails("active_storage:install");

    await t.trails("generate", "model", "user", "name:string", "avatar:attachment");
    await t.trails("db:migrate");

    await t.appFile(
      "config/routes.ts",
      `import { Trails } from "@blazetrails/trailties";
Trails.application.routes().draw(function () {
  this.resources("users", { only: ["show", "create"] });
});
`,
    );

    await t.appFile(
      "app/controllers/users-controller.ts",
      `import { ApplicationController } from "./application-controller.ts";
import { User } from "../models/user.ts";

export class UsersController extends ApplicationController {
  declare user: User;

  async show() {
    this.user = await User.find(this.params.get("id"));
    await this.render("show");
  }

  async create() {
    this.user = new User();
    await this.user.setAttributes(this._userParams());

    if (await this.user.save()) {
      await this.redirectTo(this.userUrl(this.user), { notice: "User was successfully created." });
    } else {
      await this.render("new", { status: ${JSON.stringify(Constants.UNPROCESSABLE_CONTENT)} });
    }
  }

  private _userParams() {
    return this.params.expect({ user: ["name", "avatar"] });
  }
}
`,
    );

    await t.appFile(
      "app/views/users/show.html.tse",
      `<p><%= this.user.name %></p>
<% await (await this.user.avatar.attachment)?.blob; %>
<p><%= imageTag(this.user.avatar) %></p>
`,
    );

    await t.app("development");

    await t.post("/users", {
      user: { name: "zomg", avatar: new UploadedFile(t.fileFixture("racecar.jpg")) },
    });
    expect(t.lastResponse().status, t.lastResponse().body).toBe(302);

    await t.get("/users/1");
    expect(t.lastResponse().status, t.lastResponse().body).toBe(200);
    t.assertSelect("p", { text: "zomg" });
    t.assertSelect("img", { count: 1 });
  });
});
