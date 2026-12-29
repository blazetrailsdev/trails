import "./constants.rspec.generated.js";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { include } from "@blazetrails/activesupport";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { beforeAll, beforeEach, expect, type Assertion } from "vitest";
import { InertiaRails } from "./namespaces.js";
import {
  configuration,
  DeprecatedConfiguration,
  DeprecatedHelpers,
  DeprecatedMatchers,
} from "./rspec/deprecated.js";
import {
  Assertions,
  Testing,
  TestResponse,
  Helpers as TestingHelpers,
  type Field,
  type Result,
} from "./testing.js";

type Hash = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PartialArg = Hash | ((actual: any) => unknown);

export const InertiaRenderWrapper = TestResponse;

export interface InertiaMatchers<R = unknown> {
  toHaveProps(expected: PartialArg): R;
  toHaveExactProps(expected: Hash): R;
  toHaveNoProp(key: string): R;
  toHaveViewData(expected: PartialArg): R;
  toHaveExactViewData(expected: Hash): R;
  toHaveNoViewData(key: string): R;
  toHaveFlash(expected: PartialArg): R;
  toHaveExactFlash(expected: Hash): R;
  toHaveNoFlash(key: string): R;
  toHaveScrollProps(expected: PartialArg): R;
  toHaveExactScrollProps(expected: Hash): R;
  toHaveNoScrollProp(key: string): R;
  toHaveOnceProps(expected: PartialArg): R;
  toHaveExactOnceProps(expected: Hash): R;
  toHaveNoOnceProp(key: string): R;
  toHaveLiveProps(expected: PartialArg): R;
  toHaveExactLiveProps(expected: Hash): R;
  toHaveNoLiveProp(key: string): R;
  toHaveDeferredProps(...expectedKeys: (string | { group?: string })[]): R;
  toBeInertiaResponse(): R;
  toRenderComponent(expected: string): R;
  includeProps(expected: Hash): R;
  includeViewData(expected: Hash): R;
}

declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, unused-imports/no-unused-vars
  interface Matchers<R, T> extends InertiaMatchers<R> {}
}

export const MatcherFactory = {
  defineInertiaMatcher(
    name: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    validationBlock: (actual: any, ...matcherArgs: any[]) => Result,
  ): void {
    expect.extend({
      [name](actual: unknown, ...matcherArgs: unknown[]) {
        const result = validationBlock(actual, ...matcherArgs);
        return {
          pass: result.passed,
          message: () => (this.isNot ? result.negatedMessage : result.message!),
        };
      },
    });
  },

  definePartialMatcher(name: string, field: Field): void {
    this.defineInertiaMatcher(name, (inertia: TestResponse | null, expected: PartialArg) =>
      typeof expected === "function"
        ? Assertions.validateWithBlock(inertia, field, expected)
        : Assertions.validatePartialMatch(inertia, field, expected),
    );
  },

  defineExactMatcher(name: string, field: Field): void {
    this.defineInertiaMatcher(name, (inertia: TestResponse | null, expected: Hash) =>
      Assertions.validateExactMatch(inertia, field, expected),
    );
  },

  defineKeyAbsentMatcher(name: string, field: Field): void {
    this.defineInertiaMatcher(name, (inertia: TestResponse | null, key: string) =>
      Assertions.validateKeyAbsent(inertia, field, key),
    );
  },
};

declare module "@blazetrails/actionpack/testing" {
  // eslint-disable-next-line unused-imports/no-unused-vars
  interface IntegrationTest<App> {
    inertia(): TestResponse | null;
    expectInertia(): Assertion<void, TestResponse | null>;
  }
}

interface RSpecHelpersHost {
  inertia(): TestResponse | null;
  /** @internal */
  inertiaFromDeprecatedFlag(): TestResponse | null;
}

export const Helpers = {
  inertia(this: RSpecHelpersHost): TestResponse | null {
    return (
      (rbCallSuper(this, Helpers.inertia) as TestResponse | null) ??
      this.inertiaFromDeprecatedFlag()
    );
  },

  expectInertia(this: RSpecHelpersHost): Assertion<void, TestResponse | null> {
    return expect(this.inertia());
  },
};
include(Helpers, TestingHelpers);
include(Helpers, DeprecatedHelpers);

export const RSpec = {
  configuration,
  InertiaRenderWrapper,
  MatcherFactory,
  Helpers,
  DeprecatedHelpers,
  DeprecatedMatchers,
  DeprecatedConfiguration,
};
InertiaRails.RSpec = RSpec;

include(IntegrationTest, Helpers);

beforeAll(() => {
  Testing.installBang();
});

beforeEach(() => {
  Testing.currentResponse = null;
});

DeprecatedConfiguration.installBang();

MatcherFactory.definePartialMatcher("toHaveProps", "props");
MatcherFactory.defineExactMatcher("toHaveExactProps", "props");
MatcherFactory.defineKeyAbsentMatcher("toHaveNoProp", "props");

MatcherFactory.definePartialMatcher("toHaveViewData", "viewData");
MatcherFactory.defineExactMatcher("toHaveExactViewData", "viewData");
MatcherFactory.defineKeyAbsentMatcher("toHaveNoViewData", "viewData");

MatcherFactory.definePartialMatcher("toHaveFlash", "flash");
MatcherFactory.defineExactMatcher("toHaveExactFlash", "flash");
MatcherFactory.defineKeyAbsentMatcher("toHaveNoFlash", "flash");

MatcherFactory.definePartialMatcher("toHaveScrollProps", "scrollProps");
MatcherFactory.defineExactMatcher("toHaveExactScrollProps", "scrollProps");
MatcherFactory.defineKeyAbsentMatcher("toHaveNoScrollProp", "scrollProps");

MatcherFactory.definePartialMatcher("toHaveOnceProps", "onceProps");
MatcherFactory.defineExactMatcher("toHaveExactOnceProps", "onceProps");
MatcherFactory.defineKeyAbsentMatcher("toHaveNoOnceProp", "onceProps");

MatcherFactory.definePartialMatcher("toHaveLiveProps", "liveProps");
MatcherFactory.defineExactMatcher("toHaveExactLiveProps", "liveProps");
MatcherFactory.defineKeyAbsentMatcher("toHaveNoLiveProp", "liveProps");

MatcherFactory.defineInertiaMatcher(
  "toHaveDeferredProps",
  (inertia: TestResponse | null, ...expectedKeys: (string | { group?: string })[]) =>
    Assertions.validateDeferredProps(inertia, ...expectedKeys),
);

MatcherFactory.defineInertiaMatcher("toBeInertiaResponse", (inertia: unknown) =>
  Assertions.validateInertiaResponse(inertia),
);

MatcherFactory.defineInertiaMatcher(
  "toRenderComponent",
  (inertia: TestResponse | null, expected: string) =>
    Assertions.validateComponent(inertia, expected),
);

DeprecatedMatchers.installBang();
