import { expect, it, vi } from "vitest";
import { Nokogiri } from "../lib/index.js";
import { nokoIoCallbacks } from "../lib/readable.js";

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
    lib.xmlNewDocProp,
    lib.xmlParseInNodeContext,
    lib.xmlReadIO,
    lib.xmlXIncludeProcessTreeFlags,
    lib.xmlXIncludeSetFlags,
  ]) {
    expect(fn).toBeTypeOf("function");
  }
  const exported =
    "__xmlStructuredError __xmlStructuredErrorContext htmlCreateFileParserCtxt htmlCreateMemoryParserCtxt htmlCreatePushParserCtxt htmlEntityLookup htmlNewDoc htmlNodeDump htmlParseChunk htmlParseDocument htmlReadIO htmlReadMemory xmlAddIDSafe xmlBuildURI xmlCreateFileParserCtxt xmlCreateIOParserCtxt xmlCreateIntSubset xmlCreateMemoryParserCtxt xmlCreatePushParserCtxt xmlCtxtGetLastError xmlCtxtGetOptions xmlCtxtSetOptions xmlDictLookup xmlEncodeEntitiesReentrant xmlEncodeSpecialChars xmlFreeNs xmlFreeProp xmlFreePropList xmlGetLineNo xmlGetNoNsProp xmlGetNsProp xmlGetProp xmlHashScan xmlIsBlankNode xmlIsID xmlNewDtd xmlNodeAddContent xmlNodeDumpOutput xmlNodeGetBase xmlNodeGetSpacePreserve xmlNodeSetName xmlNodeSetSpacePreserve xmlParseChunk xmlParseDocument xmlReplaceNode xmlSAX2EntityDecl xmlSAX2ExternalSubset xmlSAX2GetEntity xmlSAX2GetParameterEntity xmlSAX2HasExternalSubset xmlSAX2HasInternalSubset xmlSAX2InternalSubset xmlSAX2IsStandalone xmlSAX2ResolveEntity xmlSAX2StartDocument xmlSAX2UnparsedEntityDecl xmlSetStructuredErrorFunc xmlSplitQName2 xmlSplitQName3 xmlStrdup xmlSwitchEncodingName xmlTextMerge malloc";
  for (const fn of exported.split(" ")) expect(lib).toHaveProperty(fn, expect.any(Function));
  expect(lib.htmlTagLookup("div")).not.toBe(0);
});

it.each(["memory", "io"])("drives a SAX handler over a %s parser context", (source) => {
  const lib = Nokogiri.LibXml2!;
  const xml = "<r>text<a/></r>";
  const events: string[] = [];
  const sax = lib.malloc(lib.XmlSAXHandlerStruct.size);
  lib.heapU8().fill(0, sax, sax + lib.XmlSAXHandlerStruct.size);
  const handler = {
    initialized: 0xdeedbeaf,
    startDocument: lib.addFunction((ctx) => {
      lib.xmlSAX2StartDocument(ctx);
      events.push("startDocument");
    }, "vi"),
    startElementNs: lib.addFunction((_ctx, name) => {
      events.push(`<${lib.UTF8ToString(name)}>`);
    }, "viiiiiiiii"),
    endElementNs: lib.addFunction((_ctx, name) => {
      events.push(`</${lib.UTF8ToString(name)}>`);
    }, "viiii"),
    characters: lib.addFunction((_ctx, ch, len) => {
      events.push(lib.UTF8ToString(ch, len));
    }, "viii"),
  };
  for (const [field, value] of Object.entries(handler)) {
    lib.XmlSAXHandlerStruct.set(sax, field, value);
  }

  const io = { read: vi.fn().mockReturnValueOnce(xml).mockReturnValue(null) };
  const ctxt =
    source === "memory"
      ? lib.xmlCreateMemoryParserCtxt(xml)
      : lib.xmlCreateIOParserCtxt(0, 0, ...nokoIoCallbacks(io), 0);
  lib.free(lib.XmlParserCtxtStruct.sax(ctxt));
  lib.XmlParserCtxtStruct.setSax(ctxt, sax);
  lib.XmlParserCtxtStruct.setUserData(ctxt, ctxt);
  lib.xmlParseDocument(ctxt);
  lib.xmlFreeParserCtxt(ctxt);

  expect(events).toEqual(["startDocument", "<r>", "text", "<a>", "</a>", "</r>"]);
});

it("the first Document leaves the registry libxml2-wasm documents are in", async () => {
  await Nokogiri.loadPath["nokogiri/extension"]();
  const { XmlDocument } = Nokogiri.LibXml2!;
  const { free, finalization } = XmlDocument.getDisposableInternal();
  new Nokogiri.XML.Document().dispose();
  expect(XmlDocument.getDisposableInternal().free).toBe(free);
  expect(XmlDocument.getDisposableInternal().finalization).toBe(finalization);
});
