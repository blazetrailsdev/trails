export declare const getValue: (ptr: Pointer, type: string) => number;
export declare const setValue: (ptr: Pointer, value: number, type: string) => void;
export declare const htmlTagLookup: (tag: Pointer) => Pointer;
export declare const xmlAddDocEntity: (
  doc: XmlDocPtr,
  name: Pointer,
  type: number,
  ExternalID: Pointer,
  SystemID: Pointer,
  content: Pointer,
) => Pointer;
export declare const xmlCopyDoc: (doc: XmlDocPtr, recursive: number) => XmlDocPtr;
export declare const xmlCopyNode: (node: XmlNodePtr, extended: number) => XmlNodePtr;
export declare const xmlDocCopyNode: (
  node: XmlNodePtr,
  doc: XmlDocPtr,
  extended: number,
) => XmlNodePtr;
export declare const xmlNewDocFragment: (doc: XmlDocPtr) => XmlNodePtr;
export declare const xmlNewDocPI: (doc: XmlDocPtr, name: Pointer, content: Pointer) => XmlNodePtr;
export declare const xmlParseInNodeContext: (
  node: XmlNodePtr,
  data: Pointer,
  datalen: number,
  options: number,
  lst: Pointer,
) => number;
export declare const xmlReadIO: (
  ioread: Pointer,
  ioclose: Pointer,
  ioctx: Pointer,
  URL: Pointer,
  encoding: Pointer,
  options: number,
) => XmlDocPtr;
export declare const xmlXIncludeProcessTreeFlags: (tree: XmlNodePtr, flags: number) => number;
export declare const xmlXIncludeSetFlags: (ctxt: Pointer, flags: number) => number;
