import { rbModName } from "@blazetrails/ruby-compat/object";
import { expect, it } from "vitest";
import { Cookie } from "../lib/index.js";

it("names each Marshal coder by its whole Ruby path", () => {
  expect(rbModName(Cookie.Base64.Marshal)).toBe("Rack::Session::Cookie::Base64::Marshal");
  expect(rbModName(Cookie.Marshal)).toBe("Rack::Session::Cookie::Marshal");
});
