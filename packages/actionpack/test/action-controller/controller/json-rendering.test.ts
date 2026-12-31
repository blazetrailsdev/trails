import { hashAref } from "@blazetrails/ruby-compat/hash";
import { describe, it, expect, afterEach } from "vitest";
import { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { Response } from "../../../lib/action-dispatch/http/response.js";
import { Base } from "../../../lib/action-controller/base.js";
import { API } from "../../../lib/action-controller/api.js";
import { constDefined, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";

afterEach(() => {
  if (constDefined(Object, "PostsController", false)) rbModRemoveConst(Object, "PostsController");
});

describe("Controller JSON rendering integration", () => {
  it("renders JSON from a controller action", async () => {
    class PostsController extends Base {
      async index() {
        await this.render({ json: { posts: [{ id: 1, title: "Hello" }] } });
      }
    }

    const c = new PostsController();
    await c.dispatch("index", new Request(), await Response.new());
    const [status, headers, body] = c.toA();

    expect(status).toBe(200);
    expect(hashAref(headers, "content-type")).toBe("application/json; charset=utf-8");
    expect(JSON.parse([...(body as Iterable<string>)].join(""))).toEqual({
      posts: [{ id: 1, title: "Hello" }],
    });
  });

  it("accesses path parameters via params", async () => {
    class PostsController extends Base {
      async show() {
        const id = this.params.get("id");
        await this.render({ json: { id } });
      }
    }

    const c = new PostsController();
    await c.dispatch(
      "show",
      new Request({
        REQUEST_METHOD: "GET",
        PATH_INFO: "/posts/42",
        "action_dispatch.request.path_parameters": {
          controller: "posts",
          action: "show",
          id: "42",
        },
      }),
      await Response.new(),
    );

    expect(JSON.parse(c.response.body as string)).toEqual({ id: "42" });
  });

  it("accesses query parameters via params", async () => {
    class PostsController extends Base {
      async index() {
        const page = this.params.get("page");
        await this.render({ json: { page } });
      }
    }

    const c = new PostsController();
    await c.dispatch(
      "index",
      new Request({
        REQUEST_METHOD: "GET",
        PATH_INFO: "/posts",
        QUERY_STRING: "page=3",
      }),
      await Response.new(),
    );

    expect(JSON.parse(c.response.body as string)).toEqual({ page: "3" });
  });

  it("parses JSON request body into params", async () => {
    class PostsController extends Base {
      async create() {
        const title = this.params.get("title");
        await this.render({ json: { title }, status: ":created" });
      }
    }

    const c = new PostsController();
    await c.dispatch(
      "create",
      new Request({
        REQUEST_METHOD: "POST",
        PATH_INFO: "/posts",
        CONTENT_TYPE: "application/json",
        CONTENT_LENGTH: "20",
        "rack.input": new StringIO(JSON.stringify({ title: "New Post" })),
      }),
      await Response.new(),
    );

    expect(c.status).toBe(201);
    expect(JSON.parse(c.response.body as string)).toEqual({ title: "New Post" });
  });

  it("works end-to-end with RouteSet dispatch", async () => {
    class PostsController extends Base {
      async show() {
        const id = this.params.get("id");
        await this.render({ json: { id, found: true } });
      }
    }

    const routes = new RouteSet();
    routes.draw(function () {
      this.resources("posts");
    });
    constSet(TopLevel, "PostsController", PostsController);

    const [status, headers, body] = await routes.call({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/posts/7",
    });

    expect(status).toBe(200);
    expect(hashAref(headers, "content-type")).toBe("application/json; charset=utf-8");
    expect(JSON.parse([...(body as Iterable<string>)].join(""))).toEqual({
      id: "7",
      found: true,
    });
  });

  it("returns 404 for unmatched routes", async () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.resources("posts");
    });

    const [status, , body] = await routes.call({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/nope",
    });

    expect(status).toBe(404);
    expect([...(body as Iterable<string>)].join("")).toContain("Not Found");
  });

  it("API controller renders JSON", async () => {
    class ApiPostsController extends API {
      async index() {
        await this.render({ json: [{ id: 1 }, { id: 2 }] });
      }
    }

    const c = new ApiPostsController();
    await c.dispatch("index", new Request(), await Response.new());

    expect(c.status).toBe(200);
    expect(JSON.parse(c.response.body as string)).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("renders with custom status codes", async () => {
    class PostsController extends Base {
      async create() {
        await this.render({ json: { created: true }, status: 201 });
      }
      async destroy() {
        await this.head(":no_content");
      }
    }

    const c1 = new PostsController();
    await c1.dispatch("create", new Request(), await Response.new());
    expect(c1.status).toBe(201);

    const c2 = new PostsController();
    await c2.dispatch("destroy", new Request(), await Response.new());
    expect(c2.status).toBe(204);
    expect(c2.response.body).toBe("");
  });

  it("merges path params, query params, and body params", async () => {
    class PostsController extends Base {
      async update() {
        await this.render({
          json: {
            id: this.params.get("id"),
            title: this.params.get("title"),
            page: this.params.get("page"),
          },
        });
      }
    }

    const c = new PostsController();
    await c.dispatch(
      "update",
      new Request({
        REQUEST_METHOD: "PATCH",
        PATH_INFO: "/posts/5",
        QUERY_STRING: "page=2",
        CONTENT_TYPE: "application/json",
        CONTENT_LENGTH: "19",
        "rack.input": new StringIO(JSON.stringify({ title: "Updated" })),
        "action_dispatch.request.path_parameters": {
          controller: "posts",
          action: "update",
          id: "5",
        },
      }),
      await Response.new(),
    );

    expect(JSON.parse(c.response.body as string)).toEqual({
      id: "5",
      title: "Updated",
      page: "2",
    });
  });

  it("path params take precedence over query/body params", async () => {
    class PostsController extends Base {
      async show() {
        await this.render({ json: { id: this.params.get("id") } });
      }
    }

    const c = new PostsController();
    await c.dispatch(
      "show",
      new Request({
        REQUEST_METHOD: "GET",
        PATH_INFO: "/posts/5",
        QUERY_STRING: "id=999",
        "action_dispatch.request.path_parameters": {
          controller: "posts",
          action: "show",
          id: "5",
        },
      }),
      await Response.new(),
    );

    expect(JSON.parse(c.response.body as string)).toEqual({ id: "5" });
  });

  it("parses nested query parameters", async () => {
    class PostsController extends Base {
      async index() {
        const user = this.params.get("user");
        await this.render({ json: { user } });
      }
    }

    const c = new PostsController();
    await c.dispatch(
      "index",
      new Request({
        REQUEST_METHOD: "GET",
        PATH_INFO: "/posts",
        QUERY_STRING: "user[name]=dean&user[role]=admin",
      }),
      await Response.new(),
    );

    expect(JSON.parse(c.response.body as string)).toEqual({
      user: { name: "dean", role: "admin" },
    });
  });
});
