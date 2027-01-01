import { describe, it, expectTypeOf } from "vitest";
import { RouteSet } from "@blazetrails/actionpack";

const routes = new RouteSet();
routes.draw(function () {
  this.resources("posts");
  this.get("/about", { to: "pages#about", as: "about" });
});

describe("ActionDispatch::Routing::RouteSet url helpers", () => {
  const helpers = routes.urlHelpers();

  it("a named _url helper answers a string", () => {
    expectTypeOf(helpers.postsUrl()).toEqualTypeOf<string>();
    expectTypeOf(helpers.aboutUrl).toBeFunction();
  });

  it("a named _path helper answers a string, unless paths are turned off", () => {
    expectTypeOf(helpers.postsPath()).toEqualTypeOf<string>();
    expectTypeOf(routes.urlHelpers(true).postsPath()).toEqualTypeOf<string>();
    expectTypeOf(routes.urlHelpers(false)).not.toHaveProperty("postsPath");
    expectTypeOf(routes.urlHelpers(false).postsUrl()).toEqualTypeOf<string>();
  });

  it("url_for answers a string", () => {
    expectTypeOf(helpers.urlFor({ controller: "posts", action: "index" })).toEqualTypeOf<string>();
  });

  it("route_set path_for answers a string", () => {
    expectTypeOf(routes.pathFor({ controller: "posts", action: "index" })).toEqualTypeOf<string>();
  });
});
