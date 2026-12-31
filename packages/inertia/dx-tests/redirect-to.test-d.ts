import { describe, expectTypeOf, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import "@blazetrails/inertia";

class PostsController extends ActionController.Base {
  create() {
    return this.redirectTo("/posts", { inertia: { errors: { title: ["can't be blank"] } } });
  }
}

describe("Controller#redirect_to that stores inertia options in the session", () => {
  it("answers a promise, which no-floating-promises reports when nothing awaits it", () => {
    expectTypeOf(new PostsController().create()).toEqualTypeOf<number | Promise<number>>();
  });
});
