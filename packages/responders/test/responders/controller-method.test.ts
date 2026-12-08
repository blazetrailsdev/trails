import { beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionpack/testing";
import { block } from "@blazetrails/ruby-compat/hash";
import { constSet, extend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ControllerMethod } from "../../lib/index.js";
import { ApplicationController, Routes } from "../test-helper.js";

extend(ActionController.Base, ControllerMethod);

type Host = { resource: string[] };
type Responders = { responders(...responders: (string | object)[]): void };

const FooResponder = {
  toHtml(this: Host): unknown {
    this.resource.push("foo");
    return rbCallSuper(this, FooResponder.toHtml);
  },
};
constSet(TopLevel, "FooResponder", FooResponder);

const BarResponder = {
  toHtml(this: Host): unknown {
    this.resource.push("bar");
    return rbCallSuper(this, BarResponder.toHtml);
  },
};

const PeopleResponder = {
  toHtml(this: Host): unknown {
    this.resource.push("baz");
    return rbCallSuper(this, PeopleResponder.toHtml);
  },
};
constSet(TopLevel, "PeopleResponder", PeopleResponder);

class PeopleController extends ApplicationController {
  static {
    (this as unknown as Responders).responders("foo", BarResponder);
  }

  array: string[] | undefined;

  async index() {
    this.array = [];
    await this.respondWith(
      this.array,
      block((format: { html(block: () => unknown): void }) => {
        format.html(() => this.render({ body: "Success!" }));
      }),
    );
  }
}

class SpecialPeopleController extends PeopleController {
  static {
    (this as unknown as Responders).responders("people");
  }
}

class ControllerMethodTest extends TestCase {
  declare controller: PeopleController;

  static {
    this.tests(PeopleController);
  }
}

class ControllerMethodInheritanceTest extends TestCase {
  declare controller: SpecialPeopleController;

  static {
    this.tests(SpecialPeopleController);
  }
}

describe("ControllerMethodTest", () => {
  let tc: ControllerMethodTest;

  beforeEach(async ({ task }) => {
    tc = new ControllerMethodTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
    Object.defineProperty(tc.controller, "polymorphicUrl", {
      value: () => "/",
      configurable: true,
    });
  });

  it("foo responder gets added", async () => {
    await tc.get("index");
    expect(tc.controller.array!.includes("foo")).toBeTruthy();
  });

  it("bar responder gets added", async () => {
    await tc.get("index");
    expect(tc.controller.array!.includes("bar")).toBeTruthy();
  });
});

describe("ControllerMethodInheritanceTest", () => {
  let tc: ControllerMethodInheritanceTest;

  beforeEach(async ({ task }) => {
    tc = new ControllerMethodInheritanceTest(task.name);
    await tc.beforeSetup();
    tc.routes = Routes;
    Object.defineProperty(tc.controller, "polymorphicUrl", {
      value: () => "/",
      configurable: true,
    });
  });

  it("responder is inherited", async () => {
    await tc.get("index");
    expect(tc.controller.array!.includes("foo")).toBeTruthy();
    expect(tc.controller.array!.includes("bar")).toBeTruthy();
    expect(tc.controller.array!.includes("baz")).toBeTruthy();
  });
});
