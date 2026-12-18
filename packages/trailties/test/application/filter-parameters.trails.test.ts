import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface FilterParametersTest extends Generation {}
class FilterParametersTest extends TestCase {}
include(FilterParametersTest, Isolation);

describe("generated filter parameters", { timeout: 120_000 }, () => {
  let t: FilterParametersTest;

  beforeEach(async () => {
    t = new FilterParametersTest("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it("reach the request log filter and ActiveRecord::Base.filter_attributes", async () => {
    const output = await t.trails(
      "runner",
      `const { Base } = await import("@blazetrails/activerecord");
console.log(JSON.stringify([Trails.application.config.filterParameters, Base.filterAttributes]));`,
    );
    const [filterParameters, filterAttributes] = JSON.parse(output.trim().split("\n").at(-1)!);

    expect(filterParameters).toEqual(expect.arrayContaining(["passw", "token", "cvc"]));
    expect(filterAttributes).toEqual(expect.arrayContaining(["passw", "token", "cvc"]));
  });
});
