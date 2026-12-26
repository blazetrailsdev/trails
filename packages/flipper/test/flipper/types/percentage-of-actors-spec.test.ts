import { describe } from "vitest";
import { Flipper } from "../../../lib/flipper.js";
import { itShouldBehaveLikeAPercentage } from "../../spec-helper.js";

describe("Flipper::Types::PercentageOfActors", () => {
  itShouldBehaveLikeAPercentage(Flipper.Types.PercentageOfActors);
});
