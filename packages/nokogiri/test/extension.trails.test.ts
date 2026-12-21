import { expect, it } from "vitest";
import { Nokogiri } from "../lib/index.js";

it("seats the vendored libxml2-wasm exports on Nokogiri.LibXml2", async () => {
  await Nokogiri.loadPath["nokogiri/extension"]();
  const lib = Nokogiri.LibXml2!;
  for (const fn of [
    lib.getValue,
    lib.setValue,
    lib.htmlTagLookup,
    lib.xmlAddDocEntity,
    lib.xmlCopyDoc,
    lib.xmlCopyNode,
    lib.xmlDocCopyNode,
    lib.xmlNewDocFragment,
    lib.xmlNewDocPI,
    lib.xmlParseInNodeContext,
    lib.xmlReadIO,
    lib.xmlXIncludeProcessTreeFlags,
    lib.xmlXIncludeSetFlags,
  ]) {
    expect(fn).toBeTypeOf("function");
  }
  const name = lib.allocCStringArray(["div"]);
  try {
    expect(lib.htmlTagLookup(name + 8)).not.toBe(0);
  } finally {
    lib.free(name);
  }
});
