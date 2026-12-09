import { describe, expect, it } from "vitest";
import { URI } from "@blazetrails/ruby-compat/uri";
import { stubRequest, useTestCase } from "../../test-helper.ts";
import { Fetch } from "../../../app/models/opengraph/fetch.ts";

type URL = Parameters<Fetch["fetchDocument"]>[0];

describe("Opengraph::Fetch (trails)", () => {
  useTestCase();

  it("stops reading a body as soon as it runs over the size limit", async () => {
    const served = stubRequest("get", "https://www.example.com/", {
      status: 200,
      chunks: ["x".repeat(Fetch.MAX_BODY_SIZE + 1), "more", "and more"],
      headers: { "content-type": "text/html" },
    });

    expect(await new Fetch().fetchDocument(URI.parse("https://www.example.com") as URL)).toBeNull();
    expect(served.chunksRead()).toBe(1);
  });
});
