import { Base, Migration, Schema } from "@blazetrails/activerecord";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Notifications, type NotificationEvent as Event } from "@blazetrails/activesupport";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Methods } from "@blazetrails/rack-test";
import { include } from "@blazetrails/ruby-compat/include";
import { rbModName, TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { CodeStatistics } from "@blazetrails/trailties/code-statistics";
import { describe, expect, it } from "vitest";
import type { Generation, Rack } from "../../../trailties/test/support/isolation/abstract-unit.js";
import "../../../trailties/test/support/isolation/abstract-unit.js";

class PunditAppTest extends TestCase {}
include(PunditAppTest, Isolation);
include(PunditAppTest, Methods);
registerSpecType(/^PunditAppTest$/, PunditAppTest);

type Host = Generation &
  Omit<Rack, "get"> & {
    get(path: string): Promise<unknown>;
    lastResponse(): { status: number; body: string };
  };

describe("PunditAppTest", { concurrent: true, timeout: 120_000 }, () => {
  let t: Host;

  const get = async (path: string): Promise<{ status: number; body: string }> => {
    await t.get(path);
    return t.lastResponse();
  };

  Object.assign(PunditAppTest.prototype, {
    async setup(): Promise<void> {
      t = new PunditAppTest("test") as unknown as Host;
      await t.buildApp();
      await t.addToConfig(`
        this.config.actionDispatch.rescueResponses["Pundit::NotAuthorizedError"] = ":forbidden";
        this.config.actionDispatch.showExceptions = "all";
      `);
      await t.addToConfig('await import("@blazetrails/pundit");');
      await t.appFile(
        "app/models/author.ts",
        `import { ApplicationRecord } from "./application-record.ts";
export class Author extends ApplicationRecord {
  declare name: string;
}
`,
      );
      await t.appFile(
        "app/models/post.ts",
        `import { ApplicationRecord } from "./application-record.ts";
export class Post extends ApplicationRecord {
  static {
    this.belongsTo("author");
  }
}
`,
      );
      await t.appFile(
        "app/policies/application-policy.ts",
        `export class ApplicationPolicy {
  constructor(user, record) {
    this.user = user;
    this.record = record;
  }
  static Scope = class {
    constructor(user, scope) {
      this.user = user;
      this.scope = scope;
    }
  };
}
`,
      );
      await t.appFile(
        "app/policies/post-policy.ts",
        `import { ApplicationPolicy } from "./application-policy.ts";
export class PostPolicy extends ApplicationPolicy {
  static Scope = class extends ApplicationPolicy.Scope {
    resolve() {
      return this.scope.where({ title: ["mine", "ours"] });
    }
  };
  async isShow() {
    return true;
  }
  async isEdit() {
    return (await this.record.author).name === this.user;
  }
}
`,
      );
      await t.controller(
        "application",
        `import { ActionController } from "@blazetrails/actionpack";
import { Authorization } from "@blazetrails/pundit";
import { include } from "@blazetrails/ruby-compat/include";
export class ApplicationController extends ActionController.Base {
  static {
    include(this, Authorization);
    this.afterAction(":verifyAuthorized", { except: ["index"] });
  }
  punditUser() {
    return this.params.get("as");
  }
}
`,
      );
      await t.controller(
        "posts",
        `import { ApplicationController } from "./application-controller.ts";
import { Post } from "../models/post.ts";
export class PostsController extends ApplicationController {
  async index() {
    const titles = await this.policyScope(Post).where({ title: "mine" }).pluck("title");
    await this.render({ plain: titles.join() });
  }
  async show() {
    this.post = await this.authorize(await Post.first());
  }
  async edit() {
    await this.authorize(await Post.first());
    await this.render({ plain: "editing" });
  }
  async forgot() {
    await this.render({ plain: "forgot" });
  }
}
`,
      );
      await t.appFile(
        "app/views/posts/show.html.tse",
        '<% if (await this.policy(this.post).isEdit()) { %><a href="/posts/edit">Edit</a><% } else { %>Read only<% } %>',
      );
      await t.routes('this.get("/posts/:action", { controller: "posts" });');
      await t.app("development");

      await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
      Migration.verbose = false;
      await Schema.define({ version: 1 }, async (schema) => {
        await schema.createTable("authors", (t) => t.string("name"));
        await schema.createTable("posts", (t) => {
          t.string("title");
          t.integer("author_id");
        });
      });

      const { Author, Post } = TopLevel as unknown as Record<
        string,
        { create(attributes: object): Promise<object> }
      >;
      const author = await Author.create({ name: "ada" });
      for (const title of ["mine", "ours", "theirs"]) await Post.create({ title, author });
    },
    async teardown(): Promise<void> {
      await t.teardownApp();
      Trails.application = null;
      Trails.appClass = null;
    },
  });

  it("answers 403 when an async predicate that loads an association refuses", async () => {
    expect(await get("/posts/edit?as=ada")).toMatchObject({ status: 200, body: "editing" });
    expect((await get("/posts/edit?as=eve")).status).toBe(403);
    expect((await get("/posts/edit")).status).toBe(403);
  });

  it("finds no action for a method Pundit mixes in, nor for an override of one", async () => {
    for (const name of [
      "authorize",
      "skipAuthorization",
      "policyScope",
      "policies",
      "punditUser",
      "punditResetBang",
    ]) {
      expect((await get(`/posts/${name}?as=ada`)).status, name).toBe(404);
    }
  });

  it("chains a policy scope into one query", async () => {
    await get("/posts/index");
    const queries: string[] = [];
    const subscriber = Notifications.subscribe("sql.active_record", (event: Event) => {
      if (!["SCHEMA", "TRANSACTION"].includes(event.payload.name as string))
        queries.push(event.payload.sql as string);
    });
    try {
      expect(await get("/posts/index")).toMatchObject({ status: 200, body: "mine" });
    } finally {
      Notifications.unsubscribe(subscriber);
    }
    expect(queries).toEqual([expect.stringMatching(/^SELECT "posts"."title" FROM "posts" WHERE/)]);
  });

  it("raises for an action that forgot to authorize", async () => {
    const response = await get("/posts/forgot");
    expect(response.status).toBe(500);
    expect(response.body).toContain("Pundit::AuthorizationNotPerformedError");
  });

  it("shows a link in a view only when the awaited predicate allows it", async () => {
    expect((await get("/posts/show?as=ada")).body).toContain('<a href="/posts/edit">Edit</a>');
    const refused = (await get("/posts/show?as=eve")).body;
    expect(refused).toContain("Read only");
    expect(refused).not.toContain("<a href");
  });

  it("names the policy's nested Scope after the policy and counts the policies directory", () => {
    const { PostPolicy } = TopLevel as unknown as { PostPolicy: { Scope: never } };
    expect(rbModName(PostPolicy.Scope)).toBe("PostPolicy::Scope");
    expect(CodeStatistics.directories).toContainEqual(["Policies", "app/policies"]);
  });
});
