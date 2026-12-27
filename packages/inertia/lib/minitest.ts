import "./constants.minitest.generated.js";
import { extractOptionsBang, camelize, include, onLoad } from "@blazetrails/activesupport";
import { assert, assertNot } from "@blazetrails/activesupport/testing/assertions";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { InertiaRails } from "./namespaces.js";
import {
  Assertions,
  Testing,
  Helpers as TestingHelpers,
  type Field,
  type HelpersHost,
} from "./testing.js";

type Hash = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PartialArg = Hash | ((actual: any) => unknown);
type Host = Pick<HelpersHost, "inertia">;
type DeferredOptions = { group?: string | null; message?: string | null };

export const AssertionFactory = {
  definePartialAssertion(mod: object, name: string, field: Field): void {
    rbModDefineMethod(
      mod,
      `assertInertia${camelize(name)}`,
      function (this: Host, expected: PartialArg, message: string | null = null) {
        const result =
          typeof expected === "function"
            ? Assertions.validateWithBlock(this.inertia(), field, expected)
            : Assertions.validatePartialMatch(this.inertia(), field, expected);
        assert(result.passed, message ?? result.message);
      },
    );

    rbModDefineMethod(
      mod,
      `refuteInertia${camelize(name)}`,
      function (this: Host, expected: PartialArg, message: string | null = null) {
        const result =
          typeof expected === "function"
            ? Assertions.validateWithBlock(this.inertia(), field, expected)
            : Assertions.validatePartialMatch(this.inertia(), field, expected);
        assertNot(result.passed, message ?? result.negatedMessage);
      },
    );
  },

  defineExactAssertion(mod: object, name: string, field: Field): void {
    rbModDefineMethod(
      mod,
      `assertInertia${camelize(name)}Equal`,
      function (this: Host, expected: Hash, message: string | null = null) {
        const result = Assertions.validateExactMatch(this.inertia(), field, expected);
        assert(result.passed, message ?? result.message);
      },
    );

    rbModDefineMethod(
      mod,
      `refuteInertia${camelize(name)}Equal`,
      function (this: Host, expected: Hash, message: string | null = null) {
        const result = Assertions.validateExactMatch(this.inertia(), field, expected);
        assertNot(result.passed, message ?? result.negatedMessage);
      },
    );
  },

  defineKeyAbsentAssertion(mod: object, name: string, field: Field): void {
    rbModDefineMethod(
      mod,
      `assertNoInertia${camelize(name)}`,
      function (this: Host, key: string, message: string | null = null) {
        const result = Assertions.validateKeyAbsent(this.inertia(), field, key);
        assert(result.passed, message ?? result.message);
      },
    );
  },

  defineComponentAssertion(mod: object): void {
    rbModDefineMethod(
      mod,
      "assertInertiaComponent",
      function (this: Host, expected: string, message: string | null = null) {
        const result = Assertions.validateComponent(this.inertia(), expected);
        assert(result.passed, message ?? result.message);
      },
    );

    rbModDefineMethod(
      mod,
      "refuteInertiaComponent",
      function (this: Host, expected: string, message: string | null = null) {
        const result = Assertions.validateComponent(this.inertia(), expected);
        assertNot(result.passed, message ?? result.negatedMessage);
      },
    );
  },

  defineResponseAssertion(mod: object): void {
    rbModDefineMethod(
      mod,
      "assertInertiaResponse",
      function (this: Host, message: string | null = null) {
        const result = Assertions.validateInertiaResponse(this.inertia());
        assert(result.passed, message ?? result.message);
      },
    );

    rbModDefineMethod(
      mod,
      "refuteInertiaResponse",
      function (this: Host, message: string | null = null) {
        const result = Assertions.validateInertiaResponse(this.inertia());
        assertNot(result.passed, message ?? result.negatedMessage);
      },
    );
  },

  defineDeferredPropsAssertion(mod: object): void {
    rbModDefineMethod(
      mod,
      "assertInertiaDeferredProps",
      function (this: Host, ...keys: (string | DeferredOptions)[]) {
        const { group, message } = extractOptionsBang(keys) as DeferredOptions;
        const result = Assertions.validateDeferredProps(this.inertia(), ...(keys as string[]), {
          group,
        });
        assert(result.passed, message ?? result.message);
      },
    );

    rbModDefineMethod(
      mod,
      "refuteInertiaDeferredProps",
      function (this: Host, ...keys: (string | DeferredOptions)[]) {
        const { group, message } = extractOptionsBang(keys) as DeferredOptions;
        const result = Assertions.validateDeferredProps(this.inertia(), ...(keys as string[]), {
          group,
        });
        assertNot(result.passed, message ?? result.negatedMessage);
      },
    );
  },
};

export const Helpers = {
  assertNoInertiaProps(
    this: { assertNoInertiaProp(key: string, message?: string | null): void },
    key: string,
    message: string | null = null,
  ): void {
    InertiaRails.deprecator().warn(
      "`assert_no_inertia_props` is deprecated and will be removed in InertiaRails 4.0, " +
        "use `assert_no_inertia_prop` (singular) instead.",
    );
    this.assertNoInertiaProp(key, message);
  },
};
include(Helpers, TestingHelpers);

AssertionFactory.definePartialAssertion(Helpers, "props", "props");
AssertionFactory.defineExactAssertion(Helpers, "props", "props");
AssertionFactory.defineKeyAbsentAssertion(Helpers, "prop", "props");

AssertionFactory.definePartialAssertion(Helpers, "view_data", "viewData");
AssertionFactory.defineExactAssertion(Helpers, "view_data", "viewData");
AssertionFactory.defineKeyAbsentAssertion(Helpers, "view_data", "viewData");

AssertionFactory.definePartialAssertion(Helpers, "flash", "flash");
AssertionFactory.defineExactAssertion(Helpers, "flash", "flash");
AssertionFactory.defineKeyAbsentAssertion(Helpers, "flash", "flash");

AssertionFactory.definePartialAssertion(Helpers, "scroll_props", "scrollProps");
AssertionFactory.defineExactAssertion(Helpers, "scroll_props", "scrollProps");
AssertionFactory.defineKeyAbsentAssertion(Helpers, "scroll_prop", "scrollProps");

AssertionFactory.definePartialAssertion(Helpers, "once_props", "onceProps");
AssertionFactory.defineExactAssertion(Helpers, "once_props", "onceProps");
AssertionFactory.defineKeyAbsentAssertion(Helpers, "once_prop", "onceProps");

AssertionFactory.definePartialAssertion(Helpers, "live_props", "liveProps");
AssertionFactory.defineExactAssertion(Helpers, "live_props", "liveProps");
AssertionFactory.defineKeyAbsentAssertion(Helpers, "live_prop", "liveProps");

AssertionFactory.defineComponentAssertion(Helpers);
AssertionFactory.defineResponseAssertion(Helpers);
AssertionFactory.defineDeferredPropsAssertion(Helpers);

InertiaRails.Minitest = { AssertionFactory, Helpers };

onLoad("action_dispatch_integration_test", function (this: { setup(block: () => void): void }) {
  include(this, Helpers);

  Testing.installBang();

  this.setup(() => {
    Testing.currentResponse = null;
  });
});

type Partial_ = (expected: PartialArg, message?: string | null) => void;
type Exact = (expected: Hash, message?: string | null) => void;
type Absent = (key: string, message?: string | null) => void;

export interface InertiaAssertions {
  assertInertiaProps: Partial_;
  refuteInertiaProps: Partial_;
  assertInertiaPropsEqual: Exact;
  refuteInertiaPropsEqual: Exact;
  assertNoInertiaProp: Absent;
  assertNoInertiaProps: Absent;
  assertInertiaViewData: Partial_;
  refuteInertiaViewData: Partial_;
  assertInertiaViewDataEqual: Exact;
  refuteInertiaViewDataEqual: Exact;
  assertNoInertiaViewData: Absent;
  assertInertiaFlash: Partial_;
  refuteInertiaFlash: Partial_;
  assertInertiaFlashEqual: Exact;
  refuteInertiaFlashEqual: Exact;
  assertNoInertiaFlash: Absent;
  assertInertiaScrollProps: Partial_;
  refuteInertiaScrollProps: Partial_;
  assertInertiaScrollPropsEqual: Exact;
  refuteInertiaScrollPropsEqual: Exact;
  assertNoInertiaScrollProp: Absent;
  assertInertiaOnceProps: Partial_;
  refuteInertiaOnceProps: Partial_;
  assertInertiaOncePropsEqual: Exact;
  refuteInertiaOncePropsEqual: Exact;
  assertNoInertiaOnceProp: Absent;
  assertInertiaLiveProps: Partial_;
  refuteInertiaLiveProps: Partial_;
  assertInertiaLivePropsEqual: Exact;
  refuteInertiaLivePropsEqual: Exact;
  assertNoInertiaLiveProp: Absent;
  assertInertiaComponent(expected: string, message?: string | null): void;
  refuteInertiaComponent(expected: string, message?: string | null): void;
  assertInertiaResponse(message?: string | null): void;
  refuteInertiaResponse(message?: string | null): void;
  assertInertiaDeferredProps(...keys: (string | DeferredOptions)[]): void;
  refuteInertiaDeferredProps(...keys: (string | DeferredOptions)[]): void;
}
