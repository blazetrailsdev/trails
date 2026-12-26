import { describe, expect, it } from "vitest";
import { include } from "@blazetrails/activesupport";
import { AbstractController } from "@blazetrails/actionpack";
import { FixtureResolver } from "../../../lib/testing/resolvers.js";
import { Rendering } from "../../../lib/rendering.js";
import { Layouts } from "../../../lib/layouts.js";

function named<T extends abstract new (...args: never[]) => unknown>(klass: T, name: string): T {
  Object.defineProperty(klass, "name", { value: `AbstractControllerTests::Layouts::${name}` });
  return klass;
}

type LayoutOption = Parameters<typeof Layouts.ClassMethods.layout>[0];
type LayoutConditions = Parameters<typeof Layouts.ClassMethods.layout>[1];

class Base extends AbstractController.Base {
  declare static layout: (layout: LayoutOption, conditions?: LayoutConditions) => void;
  declare static viewPaths: (paths: unknown) => void;
  declare _actionHasLayout: boolean;
  declare _renderedFormat: unknown;

  /**
   * @inlinedFrom ActionView::Layouts#initialize rails/v8.1.4.1/actionview/lib/action_view/layouts.rb:361-364
   * @inlinedFrom ActionView::Rendering#initialize rails/v8.1.4.1/actionview/lib/action_view/rendering.rb:32-35
   */
  constructor() {
    super();
    this._actionHasLayout = true;
    this._renderedFormat = null;
  }
}
interface Base {
  render(...args: unknown[]): unknown;
}
include(Base, AbstractController.Rendering);
include(Base, Rendering);
include(Base, Layouts);
Base.abstractBang();

Base.viewPaths([
  new FixtureResolver({
    "some/template.tse": "hello",
    "layouts/overwrite.tse": "Overwrite <%= yield %>",
    "abstract-controller-tests/layouts/implied-parent.tse": "Implied <%= yield %>",
  }),
]);

class ImpliedParent extends Base {}
named(ImpliedParent, "ImpliedParent");

class ConditionalChild extends ImpliedParent {
  static {
    this.layout("overwrite", { only: "index" });
  }

  index(): unknown {
    return this.render({ template: "some/template" });
  }

  show(): unknown {
    return this.render({ template: "some/template" });
  }
}
named(ConditionalChild, "ConditionalChild");

describe("AbstractController layouts", () => {
  it("an action a condition excludes takes the layout implied by a parent that declares none", async () => {
    const shown = new ConditionalChild();
    await shown.process("show");
    expect(String(shown.responseBody)).toBe("Implied hello");

    const index = new ConditionalChild();
    await index.process("index");
    expect(String(index.responseBody)).toBe("Overwrite hello");
  });
});
