import { describe } from "vitest";
import { Flipper } from "../../../lib/flipper.js";
import { itShouldBehaveLikeAPercentage } from "../../spec-helper.js";

describe("Flipper::Types::PercentageOfTime", () => {
  itShouldBehaveLikeAPercentage(Flipper.Types.PercentageOfTime);
});
