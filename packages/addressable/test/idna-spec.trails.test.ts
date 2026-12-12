import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { expect, it } from "vitest";
import { IDNA } from "../lib/idna/pure.js";

it("IDNA.toAscii leaves the encoding of the caller's bytes alone", () => {
  const input = new TextEncoder().encode("b\u00FCcher.example");
  IDNA.toAscii(input);
  expect(rbObjEncoding(input)).toBe(Encoding.ASCII_8BIT);
});
