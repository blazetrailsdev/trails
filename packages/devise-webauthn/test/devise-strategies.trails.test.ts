import "../lib/strategies/database-authenticatable.js";
import { expect, it } from "vitest";
import { Strategies } from "@blazetrails/warden";
import { DatabaseAuthenticatable } from "../lib/strategies/database-authenticatable.js";
import "../../devise/test/integration/database-authenticatable.test.js";
import "../../devise/test/integration/http-authenticatable.test.js";
import "../../devise/test/integration/authenticatable.test.js";

it("replaces devise's password strategy", () => {
  expect(Strategies.get("databaseAuthenticatable")).toBe(DatabaseAuthenticatable);
});
