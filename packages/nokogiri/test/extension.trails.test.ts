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
  const exported =
    "__xmlStructuredError __xmlStructuredErrorContext htmlCreateFileParserCtxt htmlCreateMemoryParserCtxt htmlCreatePushParserCtxt htmlEntityLookup htmlNewDoc htmlNodeDump htmlParseChunk htmlParseDocument htmlReadIO htmlReadMemory xmlBuildURI xmlCreateFileParserCtxt xmlCreateIOParserCtxt xmlCreateIntSubset xmlCreateMemoryParserCtxt xmlCreatePushParserCtxt xmlCtxtGetLastError xmlCtxtGetOptions xmlCtxtSetOptions xmlEncodeSpecialChars xmlFreeNs xmlFreePropList xmlGetNoNsProp xmlGetNsProp xmlGetProp xmlHashScan xmlIsBlankNode xmlNewDtd xmlNodeAddContent xmlNodeDumpOutput xmlNodeGetBase xmlNodeGetSpacePreserve xmlNodeSetName xmlNodeSetSpacePreserve xmlParseChunk xmlParseDocument xmlReplaceNode xmlSAX2GetEntity xmlSAX2StartDocument xmlSetStructuredErrorFunc xmlSplitQName2 xmlStrdup xmlSwitchEncodingName";
  for (const fn of exported.split(" ")) expect(lib).toHaveProperty(fn, expect.any(Function));
  const name = lib.allocCStringArray(["div"]);
  try {
    expect(lib.htmlTagLookup(name + 8)).not.toBe(0);
  } finally {
    lib.free(name);
  }
});
