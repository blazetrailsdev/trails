import { describe, it } from "vitest";
import {
  assertEqual,
  assertNotOperator,
  assertOperator,
} from "@blazetrails/activesupport/testing/assertions";
import { rbCClass } from "@blazetrails/ruby-compat";
import { rbClassInheritedP, rbModAncestors, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { ApplicationController, SharedTestRoutes } from "../../support/abstract-unit.js";
import { Base } from "../../../lib/action-controller/base.js";

describe("RouteHelperIntegrationTest", () => {
  class FooController extends ApplicationController {}

  it("only includes one module with route helpers", () => {
    const urlHelpersModule = SharedTestRoutes.namedRoutes.urlHelpersModule;
    const pathHelpersModule = SharedTestRoutes.namedRoutes.pathHelpersModule;

    assertOperator(FooController, "<", urlHelpersModule);
    assertOperator(ApplicationController, "<", urlHelpersModule);
    assertNotOperator(Base, "<", urlHelpersModule);

    assertOperator(FooController, "<", pathHelpersModule);
    assertOperator(ApplicationController, "<", pathHelpersModule);
    assertNotOperator(Base, "<", pathHelpersModule);

    let includedModules = rbModAncestors(FooController).filter((m) => !rbObjIsKindOf(m, rbCClass));
    includedModules = includedModules.filter(
      (m) => m !== urlHelpersModule && m !== pathHelpersModule,
    );

    const modulesWithRoutes = includedModules.filter(
      (mod) =>
        rbClassInheritedP(mod, urlHelpersModule) === true ||
        rbClassInheritedP(mod, pathHelpersModule) === true,
    );

    assertEqual(1, modulesWithRoutes.length);
  });
});
