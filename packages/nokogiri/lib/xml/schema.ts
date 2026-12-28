import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";

import { Nokogiri, XML } from "../namespaces.js";
import { nokoXmlDocumentHasWrappedBlankNodes, type Document } from "./document.js";
import { Node, nokoXmlDocumentUnwrap } from "./node.js";
import { ParseOptions } from "./parse-options.js";
import {
  nokoErrorArrayPusher,
  nokoErrorList,
  nokoErrorListFree,
  nokoStructuredErrorFuncRestore,
  nokoStructuredErrorFuncSaveAndSet,
  SyntaxError,
} from "./syntax-error.js";

type SchemaParseOptions = ParseOptions | number;

class Schema {
  errors!: (SyntaxError | string)[];
  parseOptions!: SchemaParseOptions;

  /** @internal */
  private readonly _schema!: number;

  constructor(
    input: Parameters<typeof Document.parse>[0],
    parseOptions_:
      SchemaParseOptions | { parseOptions?: SchemaParseOptions } = ParseOptions.DEFAULT_SCHEMA,
  ) {
    const parseOptions =
      typeof parseOptions_ === "number" || parseOptions_ instanceof ParseOptions
        ? parseOptions_
        : (parseOptions_.parseOptions ?? ParseOptions.DEFAULT_SCHEMA);
    return new.target.fromDocument(XML.Document.parse(input), parseOptions);
  }

  static readMemory(...args: ConstructorParameters<typeof Schema>): Schema {
    return new this(...args);
  }

  static fromDocument(
    rbDocument: Document | Node,
    rbParseOptions: SchemaParseOptions | null = null,
  ): Schema {
    const libxml = Nokogiri.LibXml2!;
    let cDocument: number;
    let defensiveCopyP = false;

    if (!(rbDocument instanceof Node)) {
      throw new TypeError(
        `expected parameter to be a Nokogiri::XML::Document, received ${rbObjClassname(rbDocument)}`,
      );
    }

    if (!(rbDocument instanceof XML.Document)) {
      warn(
        "Passing a Node as the first parameter to Schema.from_document is deprecated. Please pass a Document instead. This will become an error in Nokogiri v1.17.0.",
        { category: ":deprecated" },
      );
      cDocument = libxml.XmlTreeCommonStruct.doc(rbDocument.pointerId);
    } else {
      nokoXmlDocumentUnwrap(rbDocument);
      cDocument = rbDocument.pointerId;
    }

    if (nokoXmlDocumentHasWrappedBlankNodes(rbDocument.document as Document)) {
      cDocument = libxml.xmlCopyDoc(cDocument, 1);
      defensiveCopyP = true;
    }

    try {
      const cParserContext = libxml.xmlSchemaNewDocParserCtxt(cDocument);
      return xmlSchemaParseSchema(this, cParserContext, rbParseOptions);
    } finally {
      if (defensiveCopyP) libxml.xmlFreeDoc(cDocument);
    }
  }

  validate(input: Document | string): (SyntaxError | string)[] {
    if ((input as unknown) instanceof XML.Document) {
      return this.validateDocument(input as Document);
    } else if (File.isFile(input as string)) {
      return this.validateFile(input as string);
    } else {
      throw new ArgumentError(
        "Must provide Nokogiri::XML::Document or the name of an existing file",
      );
    }
  }

  isValid(input: Document | string): boolean {
    return this.validate(input).length === 0;
  }

  /** @internal */
  private validateDocument(document: Document): (SyntaxError | string)[] {
    const libxml = Nokogiri.LibXml2!;
    nokoXmlDocumentUnwrap(document);
    const errors: (SyntaxError | string)[] = [];

    const validCtxt = libxml.xmlSchemaNewValidCtxt(this._schema);

    if (!validCtxt) throw new RuntimeError("Could not create a validation context");

    const [handler, userData] = nokoErrorList(errors as SyntaxError[], nokoErrorArrayPusher);
    let status: number;
    try {
      libxml.xmlSchemaSetValidStructuredErrors(validCtxt, handler, userData);

      status = libxml.xmlSchemaValidateDoc(validCtxt, document.pointerId);
    } finally {
      libxml.xmlSchemaFreeValidCtxt(validCtxt);
      nokoErrorListFree(userData);
    }

    if (status !== 0) {
      if (errors.length === 0) errors.push("Could not validate document");
    }

    return errors;
  }

  /** @internal */
  private validateFile(rbFilename: string): (SyntaxError | string)[] {
    const libxml = Nokogiri.LibXml2!;
    const filename = stringValueCStr(rbFilename);
    const errors: (SyntaxError | string)[] = [];

    const validCtxt = libxml.xmlSchemaNewValidCtxt(this._schema);

    if (!validCtxt) throw new RuntimeError("Could not create a validation context");

    const [handler, userData] = nokoErrorList(errors as SyntaxError[], nokoErrorArrayPusher);
    let status: number;
    try {
      libxml.xmlSchemaSetValidStructuredErrors(validCtxt, handler, userData);

      status = libxml.readLocalInputFiles(() =>
        libxml.xmlSchemaValidateFile(validCtxt, filename, 0),
      );
    } finally {
      libxml.xmlSchemaFreeValidCtxt(validCtxt);
      nokoErrorListFree(userData);
    }

    if (status !== 0) {
      if (errors.length === 0) errors.push("Could not validate file.");
    }

    return errors;
  }
}

/** @internal */
const schemas = new FinalizationRegistry<number>((schema) =>
  Nokogiri.LibXml2!.xmlSchemaFree(schema),
);

/** @internal */
function xmlSchemaParseSchema(
  rbClass: { prototype: Schema },
  cParserContext: number,
  rbParseOptions: SchemaParseOptions | null,
): Schema {
  const libxml = Nokogiri.LibXml2!;
  let savedLoader = 0;
  const handlerState = { userData: 0, handler: 0 };

  if (rbParseOptions == null) rbParseOptions = ParseOptions.DEFAULT_SCHEMA;
  const cParseOptions = typeof rbParseOptions === "number" ? rbParseOptions : rbParseOptions.toI();

  const rbErrors: SyntaxError[] = [];
  nokoStructuredErrorFuncSaveAndSet(handlerState, rbErrors, nokoErrorArrayPusher);
  const [handler, userData] = nokoErrorList(rbErrors, nokoErrorArrayPusher);

  let cSchema: number;
  try {
    libxml.xmlSchemaSetParserStructuredErrors(cParserContext, handler, userData);

    if (cParseOptions & ParseOptions.NONET) {
      savedLoader = libxml.xmlGetExternalEntityLoader();
      libxml.xmlSetExternalEntityLoader(libxml.xmlNoNetExternalEntityLoader());
    }

    cSchema = libxml.readLocalInputFiles(() => libxml.xmlSchemaParse(cParserContext));
  } finally {
    if (savedLoader) libxml.xmlSetExternalEntityLoader(savedLoader);

    libxml.xmlSchemaFreeParserCtxt(cParserContext);
    nokoErrorListFree(userData);
    nokoStructuredErrorFuncRestore(handlerState);
  }

  if (!cSchema) {
    const exception = SyntaxError.aggregate(rbErrors);
    if (exception !== null) {
      throw exception;
    } else {
      throw new RuntimeError("Could not parse document");
    }
  }

  const rbSchema = Object.assign(Object.create(rbClass.prototype) as Schema, {
    _schema: cSchema,
    errors: rbErrors,
    parseOptions: rbParseOptions,
  });
  schemas.register(rbSchema, cSchema);
  return rbSchema;
}

const SchemaFactory = new Proxy(Schema, {
  apply: (_target, _thisArg, args) =>
    new SchemaFactory(...(args as ConstructorParameters<typeof Schema>)),
}) as typeof Schema & ((...args: ConstructorParameters<typeof Schema>) => Schema);
type SchemaFactory = Schema;
Schema.prototype.constructor = SchemaFactory;

export { SchemaFactory as Schema };

XML.Schema = SchemaFactory;
