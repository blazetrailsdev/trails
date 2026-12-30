import { ActionController, RouteSet, type Request } from "@blazetrails/actionpack";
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
      cached: (post: { id: number }) => post.id,
      layout: (lookupContext, formats, keys) => {
        expectTypeOf(formats).toEqualTypeOf<readonly string[]>();
        // @ts-expect-error Ruby raises NoMethodError: undefined method 'findLayout' for a LookupContext
        lookupContext.findLayout(keys);
        return null;
      },
    });
    await this.redirectTo(function (this: PostsController) {
      return this.isAdmin ? "/admin" : "/";
    });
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
      this.get("/d", {
        to: "d#show",
        // @ts-expect-error Ruby raises NoMethodError: undefined method 'secure?' for a Request
        constraints: (request) => request.isSecure(),
      });
    });
  });
});
