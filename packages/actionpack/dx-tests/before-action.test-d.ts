import { describe, it, expectTypeOf } from "vitest";
import { ActionController } from "@blazetrails/actionpack";

class PostsController extends ActionController.Base {
  static {
    this.beforeAction(":_setPost", { only: ["show", "edit"] });
    this.beforeAction((controller) => {
      expectTypeOf(controller).toEqualTypeOf<PostsController>();
    });
    this.afterAction(":_log", { except: "index" });
    this.aroundAction(":_wrap");
    this.skipBeforeAction(":_setPost", { only: "edit" });
  }

  _setPost(): void {}
}

class AuditedController extends PostsController {
  audited = true;

  static {
    this.beforeAction({
      before(controller) {
        expectTypeOf(controller).toEqualTypeOf<AuditedController>();
      },
    });
    this.aroundAction({
      async around(controller, block) {
        if (controller.audited) await block();
      },
    });
    this.afterAction({ after: (controller: AuditedController) => controller.audited });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'auditor' for an AuditedController
    this.beforeAction({ before: (controller) => controller.auditor });
  }
}

describe("AbstractController::Callbacks", () => {
  it("before_action answers void", () => {
    expectTypeOf(AuditedController.beforeAction(":_setPost")).toEqualTypeOf<void>();
  });

  it("only takes a string or an array of strings", () => {
    // @ts-expect-error — `only` is not a number
    PostsController.beforeAction(":_setPost", { only: 1 });
  });
});
