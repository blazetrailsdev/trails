import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { IntegrationNotFound } from "@blazetrails/state-machines/error";
import { assertRaises } from "../../support/assertions.js";

describe("IntegrationFinderTest", () => {
  beforeEach(() => {
    Integrations.reset();
  });

  it("should raise an exception if invalid", async () => {
    const exception: any = await assertRaises(IntegrationNotFound, () => {
      Integrations.findByName("invalid");
    });
    expect(exception.message).toEqual(
      ":invalid is an invalid integration. No integrations registered",
    );
  });

  it("should have no integrations", () => {
    expect(Integrations.list).toHaveLength(0);
  });
});
