import { expect, it } from "vitest";
import { Kaminari } from "../lib/namespaces.js";
import "../lib/actionview.js";

it("loads on its own", () => {
  expect(Kaminari.config().pageMethodName).toBe("page");
});
