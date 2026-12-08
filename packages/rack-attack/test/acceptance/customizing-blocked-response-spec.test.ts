import { get, lastResponse } from "../spec-helper.js";
import { silenceWarnings } from "@blazetrails/activesupport/core-ext/kernel/reporting";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack } from "../../lib/index.js";

describe("Customizing block responses", () => {
  beforeEach(() => {
    Attack.blocklist("block 1.2.3.4", (request) => request.ip === "1.2.3.4");
  });

  it("can be customized", async () => {
    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(403);

    Attack.blocklistedResponder = (_req) => [503, {}, ["Blocked"]];

    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(503);
    expect(lastResponse().body).toEqual("Blocked");
  });

  it("exposes match data", async () => {
    let matched: unknown = null;
    let matchType: unknown = null;

    Attack.blocklistedResponder = (req) => {
      matched = req.env["rack.attack.matched"];
      matchType = req.env["rack.attack.match_type"];

      return [503, {}, ["Blocked"]];
    };

    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(matched).toEqual("block 1.2.3.4");
    expect(matchType).toEqual("blocklist");
  });

  it("supports old style", async () => {
    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(403);

    silenceWarnings(() => {
      Attack.blocklistedResponse = (_env) => [503, {}, ["Blocked"]];
    });

    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(503);
    expect(lastResponse().body).toEqual("Blocked");
  });
});
