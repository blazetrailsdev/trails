import { describe, expect, it } from "vitest";
import { Graylog2 } from "../../lib/formatters/graylog2.js";

describe("Lograge::Formatters::Graylog2", () => {
  const payload = () => ({
    custom: "data",
    status: 200,
    method: "GET",
    path: "/",
    controller: "welcome",
    action: "index",
  });

  const subject = () => new Graylog2().call(payload());

  it("provides the ':_custom' attribute", () => {
    expect(subject()._custom).toEqual("data");
  });

  it("provides the serialized ':short_message' attribute", () => {
    expect(subject().short_message).toEqual("[200] GET / (welcome#index)");
  });
});
