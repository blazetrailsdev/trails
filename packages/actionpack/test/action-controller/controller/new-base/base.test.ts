import { constSetPath } from "../../../support/const-set-path.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { assertEqual } from "@blazetrails/activesupport/testing/assertions";
import { beforeEach, describe, it } from "vitest";
import { Base } from "../../../../lib/action-controller/base.js";
import { Rack } from "../../../support/abstract-unit.js";

constSet(TopLevel, "Dispatching", { name: "Dispatching" });
constSet(constGet(Object, "Dispatching") as object, "Submodule", {
  name: "Dispatching::Submodule",
});

class SimpleController extends Base {
  static {
    this.beforeAction(":authenticate");
  }

  async index(): Promise<void> {
    await this.render({ body: "success" });
  }

  async modifyResponseBody(): Promise<void> {
    await this.setResponseBody("success");
  }

  async modifyResponseBodyTwice(): Promise<void> {
    const ret = "success";
    await this.setResponseBody(ret);
    await this.setResponseBody(`${ret}!`);
  }

  modifyResponseHeaders(): void {}

  async showActions(): Promise<void> {
    await this.render({ body: `actions: ${[...this.actionMethods()].sort().join(", ")}` });
  }

  private authenticate(): void {}
}

class EmptyController extends Base {}
class SubEmptyController extends EmptyController {}
class NonDefaultPathController extends Base {
  static override controllerPath(): string {
    return "i_am_not_default";
  }
}

class ContainedEmptyController extends Base {}
class ContainedSubEmptyController extends ContainedEmptyController {}
class ContainedNonDefaultPathController extends Base {
  static override controllerPath(): string {
    return "i_am_extremely_not_default";
  }
}
const Submodule = {
  ContainedEmptyController,
  ContainedSubEmptyController,
  ContainedNonDefaultPathController,
};

for (const [klass, name] of [
  [SimpleController, "Dispatching::SimpleController"],
  [EmptyController, "Dispatching::EmptyController"],
  [SubEmptyController, "Dispatching::SubEmptyController"],
  [NonDefaultPathController, "Dispatching::NonDefaultPathController"],
  [ContainedEmptyController, "Dispatching::Submodule::ContainedEmptyController"],
  [ContainedSubEmptyController, "Dispatching::Submodule::ContainedSubEmptyController"],
  [ContainedNonDefaultPathController, "Dispatching::Submodule::ContainedNonDefaultPathController"],
] as const) {
  Object.defineProperty(klass, "name", { value: name });
}
constSetPath("Dispatching::SimpleController", SimpleController);

class BaseTest extends Rack.TestCase {}

describe("BaseTest", () => {
  let t: BaseTest;

  const assertBody = (body: string): void => t.assertBody(body);

  const assertStatus = (code: number): void => t.assertStatus(code);

  const assertContentType = (type: string): void => t.assertContentType(type);

  beforeEach(({ task }) => {
    t = new BaseTest(task.name);
  });

  it("simple dispatching", async () => {
    await t.get("/dispatching/simple/index");

    assertBody("success");
    assertStatus(200);
    assertContentType("text/plain; charset=utf-8");
  });

  it("directly modifying response body", async () => {
    await t.get("/dispatching/simple/modifyResponseBody");

    assertBody("success");
  });

  it("directly modifying response body twice", async () => {
    await t.get("/dispatching/simple/modifyResponseBodyTwice");

    assertBody("success!");
  });

  it("controller path", () => {
    assertEqual("dispatching/empty", EmptyController.controllerPath());
    assertEqual(EmptyController.controllerPath(), new EmptyController().controllerPath());
  });

  it("non-default controller path", () => {
    assertEqual("i_am_not_default", NonDefaultPathController.controllerPath());
    assertEqual(
      NonDefaultPathController.controllerPath(),
      new NonDefaultPathController().controllerPath(),
    );
  });

  it("sub controller path", () => {
    assertEqual("dispatching/sub_empty", SubEmptyController.controllerPath());
    assertEqual(SubEmptyController.controllerPath(), new SubEmptyController().controllerPath());
  });

  it("namespaced controller path", () => {
    assertEqual(
      "dispatching/submodule/contained_empty",
      Submodule.ContainedEmptyController.controllerPath(),
    );
    assertEqual(
      Submodule.ContainedEmptyController.controllerPath(),
      new Submodule.ContainedEmptyController().controllerPath(),
    );
  });

  it("namespaced non-default controller path", () => {
    assertEqual(
      "i_am_extremely_not_default",
      Submodule.ContainedNonDefaultPathController.controllerPath(),
    );
    assertEqual(
      Submodule.ContainedNonDefaultPathController.controllerPath(),
      new Submodule.ContainedNonDefaultPathController().controllerPath(),
    );
  });

  it("namespaced sub controller path", () => {
    assertEqual(
      "dispatching/submodule/contained_sub_empty",
      Submodule.ContainedSubEmptyController.controllerPath(),
    );
    assertEqual(
      Submodule.ContainedSubEmptyController.controllerPath(),
      new Submodule.ContainedSubEmptyController().controllerPath(),
    );
  });

  it("controller name", () => {
    assertEqual("empty", EmptyController.controllerName());
    assertEqual("contained_empty", Submodule.ContainedEmptyController.controllerName());
  });

  it("non-default path controller name", () => {
    assertEqual("non_default_path", NonDefaultPathController.controllerName());
    assertEqual(
      "contained_non_default_path",
      Submodule.ContainedNonDefaultPathController.controllerName(),
    );
  });

  it("sub controller name", () => {
    assertEqual("sub_empty", SubEmptyController.controllerName());
    assertEqual("contained_sub_empty", Submodule.ContainedSubEmptyController.controllerName());
  });

  // PERMANENT-SKIP: docs/porting/visibility.md, "Method visibility is compile-time only": `authenticate` is private in Rails (`base_test.rb:31`) and `action_methods` reads `public_instance_methods`.
  it.skip("action methods", async () => {
    assertEqual(
      new Set([
        "index",
        "modifyResponseHeaders",
        "modifyResponseBodyTwice",
        "modifyResponseBody",
        "showActions",
      ]),
      SimpleController.actionMethods(),
    );

    assertEqual(new Set(), EmptyController.actionMethods());
    assertEqual(new Set(), Submodule.ContainedEmptyController.actionMethods());

    await t.get("/dispatching/simple/showActions");
    assertBody(
      "actions: index, modifyResponseBody, modifyResponseBodyTwice, modifyResponseHeaders, showActions",
    );
  });
});
