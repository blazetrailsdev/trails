import { get, lastResponse } from "../spec-helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Attack, Request } from "../../lib/index.js";

type AuthorizedRequest = Request & { isAuthorized?(): boolean };

describe("Extending the request object", () => {
  beforeEach(() => {
    (Request.prototype as AuthorizedRequest).isAuthorized = function (this: Request) {
      return this.env["APIKey"] === "private-secret";
    };

    Attack.blocklist(
      "unauthorized requests",
      (request) => !(request as AuthorizedRequest).isAuthorized!(),
    );
  });

  afterEach(() => {
    delete (Request.prototype as AuthorizedRequest).isAuthorized;
  });

  it("forbids request if blocklist condition is true", async () => {
    await get("/");

    expect(lastResponse().status).toEqual(403);
  });

  it("succeeds if blocklist condition is false", async () => {
    await get("/", {}, { APIKey: "private-secret" });

    expect(lastResponse().status).toEqual(200);
  });
});
