import { describe, expectTypeOf, it } from "vitest";
import type {} from "@blazetrails/trailties/test-help";
import { TestCase } from "@blazetrails/activesupport/test-case";

describe("test-help types the fixtures class methods on TestCase", () => {
  it("transactional tests are switched per database", () => {
    expectTypeOf(TestCase.skipTransactionalTestsForDatabase("stats")).toEqualTypeOf<void>();
    expectTypeOf(TestCase.useTransactionalTestsForDatabase("stats")).toEqualTypeOf<void>();
    TestCase.useTransactionalTestsForDatabase("stats", false);
    // @ts-expect-error the database is named by a string
    TestCase.skipTransactionalTestsForDatabase(1);
  });
});

it("hands a test its TestCase", ({ testCase }) => {
  expectTypeOf(testCase).toEqualTypeOf<TestCase>();
});
