import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { ActionController } from "@blazetrails/actionpack";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Widget } from "../dummy-app/app/models.js";
import { teardown } from "../support/teardown.js";

class PlainController extends ActionController.Base {
  static {
    constSet(TopLevel, "PlainController", this);
  }

  widget: Widget | null = null;

  async create(): Promise<void> {
    this.widget = await Widget.create({ name: "a" });
    await this.head(":ok");
  }
}

class NoUserController extends PlainController {
  static {
    constSet(TopLevel, "NoUserController", this);
    this.beforeAction(":setPaperTrailWhodunnit");
  }
}

class AsyncUserController extends NoUserController {
  static {
    constSet(TopLevel, "AsyncUserController", this);
  }

  userForPaperTrail(): Promise<string> {
    return new Promise((resolve) => setTimeout(() => resolve("later user"), 2));
  }
}

class GetterUserController extends NoUserController {
  static {
    constSet(TopLevel, "GetterUserController", this);
  }

  get currentUser(): { id: number } {
    return { id: 7 };
  }
}

describe("PaperTrail::Trails::Controller", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  let name: string;
  let tc: ControllerTestCase | null = null;

  beforeEach(({ task }) => {
    name = task.name;
  });

  afterEach(async () => {
    if (tc) await teardown(tc);
    tc = null;
    IsolatedExecutionState.delete("paper_trail");
  });

  async function whodunnitFrom(controller: typeof PlainController): Promise<unknown> {
    class PlainControllerTest extends ControllerTestCase {
      static {
        this.tests(controller);
      }
    }
    tc = new PlainControllerTest(name);
    await tc.beforeSetup();
    let widget: Widget;
    await tc.withRouting(async (set) => {
      set.draw(function () {
        this.post("/create", { to: `${controller.controllerPath()}#create` });
      });
      await tc!.post("create");
      widget = (tc as unknown as { assigns(name: string): Widget }).assigns("widget");
    });
    return (await widget!.versions.last())!.whodunnit;
  }

  it("does not set whodunnit unless the app asks for it", async () => {
    expect(await whodunnitFrom(PlainController)).toBeNull();
    expect(PaperTrail.request().isEnabled()).toBe(true);
    expect(PaperTrail.request().controllerInfo).toEqual({});
  });

  it("records null when the controller has no currentUser", async () => {
    expect(await whodunnitFrom(NoUserController)).toBeNull();
  });

  it("records the user a currentUser getter answers", async () => {
    expect(await whodunnitFrom(GetterUserController)).toBe("7");
  });

  it("records the user an async userForPaperTrail resolves to", async () => {
    expect(await whodunnitFrom(AsyncUserController)).toBe("later user");
  });
});
