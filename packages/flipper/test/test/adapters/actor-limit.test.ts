import { beforeEach, describe, expect, it } from "vitest";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import { sharedAdapterTests } from "../../../lib/test/shared-adapter-test.js";

const { ActorLimit, Memory } = Flipper.Adapters;

describe("Flipper::Adapters::ActorLimitTest", () => {
  const newAdapter = () => new ActorLimit(new Memory(), 5);
  let feature: Feature;

  beforeEach(() => {
    feature = Flipper.new(newAdapter()).get("stats");
  });

  sharedAdapterTests(newAdapter);

  it("enable fails when limit exceeded", async () => {
    for (let i = 0; i < 5; i++) await feature.enable(new Flipper.Actor(`User;${i}`));

    await expect(feature.enable(new Flipper.Actor("User;6"))).rejects.toThrow(
      ActorLimit.LimitExceeded,
    );
  });
});
