# @blazetrails/libxml2-wasm

[libxml2-wasm](https://github.com/jameslan/libxml2-wasm) 0.7.2, rebuilt with
the libxml2 exports that `@blazetrails/nokogiri` and `@blazetrails/libxml-ruby`
call and upstream does not export:

- `htmlCreateFileParserCtxt`
- `htmlCreateMemoryParserCtxt`
- `htmlCreatePushParserCtxt`
- `htmlEntityLookup`
- `htmlNewDoc`
- `htmlNodeDump`
- `htmlParseChunk`
- `htmlParseDocument`
- `htmlReadIO`
- `htmlReadMemory`
- `htmlTagLookup`
- `xmlAddDocEntity`
- `xmlAddIDSafe`
- `xmlBuildURI`
- `xmlCopyDoc`
- `xmlCopyNode`
- `xmlCreateFileParserCtxt`
- `xmlCreateIntSubset`
- `xmlCreateIOParserCtxt`
- `xmlCreateMemoryParserCtxt`
- `xmlCreatePushParserCtxt`
- `xmlCtxtGetLastError`
- `xmlCtxtGetOptions`
- `xmlCtxtSetOptions`
- `xmlDictLookup`
- `xmlDocCopyNode`
- `xmlEncodeEntitiesReentrant`
- `xmlEncodeSpecialChars`
- `xmlFreeNs`
- `xmlFreeProp`
- `xmlFreePropList`
- `xmlGetExternalEntityLoader`
- `xmlGetLineNo`
- `xmlGetNoNsProp`
- `xmlGetNsProp`
- `xmlGetProp`
- `xmlHashScan`
- `xmlIsBlankNode`
- `xmlIsID`
- `xmlNewDocFragment`
- `xmlNewDocPI`
- `xmlNewDocProp`
- `xmlNewDtd`
- `xmlNoNetExternalEntityLoader`
- `xmlNodeAddContent`
- `xmlNodeDumpOutput`
- `xmlNodeGetBase`
- `xmlNodeGetSpacePreserve`
- `xmlNodeSetName`
- `xmlNodeSetSpacePreserve`
- `xmlParseCharEncoding`
- `xmlParseChunk`
- `xmlParseDocument`
- `xmlParseInNodeContext`
- `xmlReadIO`
- `xmlReplaceNode`
- `xmlSAX2EntityDecl`
- `xmlSAX2ExternalSubset`
- `xmlSAX2GetEntity`
- `xmlSAX2GetParameterEntity`
- `xmlSAX2HasExternalSubset`
- `xmlSAX2HasInternalSubset`
- `xmlSAX2InternalSubset`
- `xmlSAX2IsStandalone`
- `xmlSAX2ResolveEntity`
- `xmlSAX2StartDocument`
- `xmlSAX2UnparsedEntityDecl`
- `xmlSchemaValidateFile`
- `xmlSetExternalEntityLoader`
- `xmlSetStructuredErrorFunc`
- `xmlSplitQName2`
- `xmlSplitQName3`
- `xmlStrdup`
- `__xmlStructuredError`
- `__xmlStructuredErrorContext`
- `xmlSwitchEncodingName`
- `xmlTextMerge`
- `xmlXIncludeProcessTreeFlags`
- `xmlXIncludeSetFlags`
- `xmlXPathCmpNodes`
- `malloc`, `getValue`, `setValue`, `UTF8ToString`, `lengthBytesUTF8`, `stringToUTF8`, `heapU8`

Those packages depend on it under the name `libxml2-wasm`, so
`libxml2-wasm/lib/*` imports resolve here. Apart from the added exports it is
upstream's JavaScript API, except that `""` reaches libxml2 as an empty C string
and not as `NULL`, and that `xmlNodeGetContent` returns `null`, not `""`, where
libxml2 returns `NULL`.

`wasm/build.sh` rebuilds `wasm/libxml2raw.mjs` from pinned sources in Docker:
the libxml2-wasm and libxml2 commits, and the emsdk image digest.

It applies the libxml2 patches in `wasm/patches/`, which
`Nokogiri::LIBXML2_PATCHES` lists:

- `0001-Serialize-HTML-attributes-as-libxml2-2.13.patch`: the HTML serializer
  writes attributes as libxml2 2.13.9 does, the version nokogiri bundles. 2.14
  stopped escaping `<` and `>` in `href`, `src`, `action` and `<a name>`.
