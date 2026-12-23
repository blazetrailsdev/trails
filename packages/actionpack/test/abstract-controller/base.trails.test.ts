import { describe, expect, it } from "vitest";
import { Concern, extend } from "@blazetrails/activesupport";
import { defineModule, include } from "@blazetrails/ruby-compat/include";
import { ActionNotFound, Base } from "../../lib/abstract-controller/base.js";

describe("AbstractController::Base, a controller's non-action helper", () => {
  class FleetController extends Base {
    ran: string[] = [];
    show(): void {
      this.ran.push(this._ringoFailure());
      this.ran.push(this.#crew());
    }
    _ringoFailure(): string {
      return "_ringoFailure";
    }
    #crew(): string {
      return "#crew";
    }
  }

  it("leaves a `_`-prefixed or `#private` helper out of action_methods", () => {
    expect([...FleetController.actionMethods()]).toEqual(["show"]);
    expect(new FleetController().isAvailableAction("_ringoFailure")).toBe(false);
  });

  it("refuses to dispatch a helper as an action", async () => {
    const controller = new FleetController();

    await expect(controller.process("_ringoFailure")).rejects.toThrow(ActionNotFound);
    await controller.process("show");

    expect(controller.ran).toEqual(["_ringoFailure", "#crew"]);
  });
});

describe("AbstractController::Base, an override of an internal method", () => {
  it("does not list an overridden private hook as an action", () => {
    class LogController extends Base {
      index(): void {}
      override async processAction(action: string, ...args: unknown[]): Promise<unknown> {
        return super.processAction(action, ...args);
      }
      override methodForAction(actionName: string): string | undefined {
        return super.methodForAction(actionName);
      }
    }

    expect([...LogController.actionMethods()]).toEqual(["index"]);
  });
});

describe("AbstractController::Base, an included module's protected and private methods", () => {
  const Authorizing = defineModule(
    { preview(): void {} },
    { authorize(): void {}, punditUser(): void {} },
    { secret(): void {} },
  );

  class ApplicationController extends Base {}
  include(ApplicationController, Authorizing);

  class PostsController extends ApplicationController {
    show(): void {}
  }

  it("leaves them out of action_methods, in a subclass too, and keeps the public ones", () => {
    expect([...ApplicationController.actionMethods()]).toEqual(["preview"]);
    expect([...PostsController.actionMethods()].sort()).toEqual(["preview", "show"]);
    expect(new PostsController().isAvailableAction("authorize")).toBe(false);
  });

  it("refuses to dispatch one as an action", async () => {
    await expect(new PostsController().process("authorize")).rejects.toThrow(ActionNotFound);
  });

  it("leaves out one a Concern declares", () => {
    const Moderating = defineModule({}, { moderate(): void {} });
    extend(Moderating, Concern);
    class CommentsController extends Base {
      show(): void {}
    }
    include(CommentsController, Moderating);
    expect([...CommentsController.actionMethods()]).toEqual(["show"]);
  });

  it("keeps out an override, public, protected or in a subclass", () => {
    class PlainController extends Base {
      punditUser(): void {}
    }
    include(PlainController, Authorizing);
    class ProtectedController extends Base {
      protected punditUser(): void {}
    }
    include(ProtectedController, Authorizing);
    class SubclassController extends ApplicationController {
      punditUser(): void {}
    }
    for (const klass of [PlainController, ProtectedController, SubclassController]) {
      expect([...klass.actionMethods()]).toEqual(["preview"]);
      expect(new klass().isAvailableAction("punditUser")).toBe(false);
    }
  });

  it("lists a name whose nearest module declares it public", () => {
    class LayeredController extends Base {}
    include(LayeredController, Authorizing);
    include(LayeredController, defineModule({ secret(): void {} }));
    expect([...LayeredController.actionMethods()].sort()).toEqual(["preview", "secret"]);
  });
});
