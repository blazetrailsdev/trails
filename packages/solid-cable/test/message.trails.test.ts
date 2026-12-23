import { beforeAll, describe, expect, it } from "vitest";
import { Message } from "../lib/index.js";
import { loadCableSchema } from "./support/cable-schema.js";
import { useDummyApplication } from "./support/config-stubs.js";

describe("SolidCable::Message", () => {
  useDummyApplication();

  beforeAll(async () => {
    await loadCableSchema();
    await Message.loadSchema();
  });

  it("broadcastable orders by the quoted id", async () => {
    expect(await Message.broadcastable(["foo"], 0).toSql()).toMatch(
      /ORDER BY [`"]solid_cable_messages[`"]\.[`"]id[`"] ASC$/,
    );
  });
});
