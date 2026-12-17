import { describe, expect, it } from "vitest";
import { StructuredEventSubscriber } from "../../lib/structured-event-subscriber.js";

class TestSubscriber extends StructuredEventSubscriber {
  static eventMethods(): string[] {
    return this.fetchPublicMethods(new StructuredEventSubscriber(), false);
  }
}

describe("StructuredEventSubscriber (trails)", () => {
  it("subscribes only to its public events", () => {
    expect(TestSubscriber.eventMethods().sort()).toEqual(["sql", "strict_loading_violation"]);
  });
});
