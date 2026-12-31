import {
  ActionController,
  HostAuthorization,
  RouteSet,
  SSL,
  type Request,
} from "@blazetrails/actionpack";
import { describe, expectTypeOf, it } from "vitest";

class PostsController extends ActionController.Base {
  isAdmin = true;

  static {
    this.layout((controller) => {
      expectTypeOf(controller).toEqualTypeOf<PostsController>();
      return controller.isAdmin ? "admin" : "application";
    });
    this.layout((controller: PostsController) => String(controller.isAdmin), { only: "show" });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'admin?' for a PostsController
    this.layout((controller) => controller.isAdministrator);
  }

  async show() {
    await this.render({
      partial: "post",
      collection: [],
      cached: (post) => {
        expectTypeOf(post).toEqualTypeOf<unknown>();
        // @ts-expect-error Ruby does not know the class of the item, so it is annotated
        return post.id;
      },
      layout: (lookupContext, formats, keys) => {
        expectTypeOf(formats).toEqualTypeOf<readonly string[]>();
        // @ts-expect-error Ruby raises NoMethodError: undefined method 'findLayout' for a LookupContext
        lookupContext.findLayout(keys);
        return null;
      },
    });
    await this.render({ partial: "post", cached: (post: { id: number }) => post.id });
  }

  async create() {
    await this.redirectTo((controller) => {
      expectTypeOf(controller.isAdmin).toEqualTypeOf<boolean>();
      return controller.isAdmin ? "/admin" : "/";
    });
    await this.redirectTo(function () {
      return this.isAdmin ? "/admin" : "/";
    });
    await this.redirectTo(function (this: PostsController) {
      return this.isAdmin ? "/admin" : "/";
    });
    await this.redirectBackOrTo((controller) => (controller.isAdmin ? "/admin" : "/"));
    await this.redirectBack({ fallbackLocation: (controller) => String(controller.isAdmin) });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'administrator?' for a PostsController
    await this.redirectTo((controller) => controller.isAdministrator);
  }
}

describe("layout, render and redirectTo", () => {
  it("type the arguments of their callbacks", () => {
    expectTypeOf(PostsController.layout).returns.toEqualTypeOf<void>();
  });
});

describe("a route constraint", () => {
  const routes = new RouteSet();

  it("is given the request, or the path parameters and the request", () => {
    routes.draw(function () {
      this.get("/a", {
        to: "a#show",
        constraints: (request) => {
          expectTypeOf(request).toExtend<Request>();
          return request.ssl;
        },
      });
      this.get("/b/:id", {
        to: "b#show",
        constraints: (params, request) => {
          expectTypeOf(params.id).toEqualTypeOf<unknown>();
          expectTypeOf(request).toEqualTypeOf<Request>();
          return params.id === "1" && request.ssl;
        },
      });
      this.get("/c", { to: "c#show", constraints: (request: Request) => request.ssl });
      this.get("/e", { to: "e#show", constraints: { call: (request) => request.ssl } });
      this.get("/f", {
        to: "f#show",
        constraints: {
          call(params, request) {
            return params.id === "1" && request.ssl;
          },
        },
      });
      this.get("/g", {
        to: "g#show",
        // @ts-expect-error Ruby raises NoMethodError: undefined method 'secure?' for a Request
        constraints: { call: (request) => request.isSecure() },
      });
      this.get("/d", {
        to: "d#show",
        // @ts-expect-error Ruby raises NoMethodError: undefined method 'secure?' for a Request
        constraints: (request) => request.isSecure(),
      });
    });
  });
});

describe("an object that answers call", () => {
  it("is typed as a route concern", () => {
    new RouteSet().draw(function () {
      this.concern("commentable", { call: (mapper) => mapper.resources("comments") });
      this.concern("taggable", (mapper) => mapper.resources("tags"));
      this.concern(
        "likeable",
        class {
          static call(mapper: { resources(name: string): void }) {
            mapper.resources("likes");
          }
        },
      );
      // @ts-expect-error Ruby raises NoMethodError: undefined method 'resource_list' for a Mapper
      this.concern("rateable", { call: (mapper) => mapper.resourceList("ratings") });
    });
  });

  it("is typed as a middleware's app", () => {
    new SSL({ call: async (env) => [200, { host: String(env.HTTP_HOST) }, []] });
    new HostAuthorization({ call: async (env) => [200, { host: String(env.HTTP_HOST) }, []] }, []);
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'host' for a Hash
    new SSL({ call: async (env) => [200, { host: env.HTTP_HOST.host }, []] });
  });
});
