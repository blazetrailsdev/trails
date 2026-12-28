import { SyntaxError as NokogiriSyntaxError } from "../syntax-error.js";
import { Nokogiri, XML } from "../namespaces.js";

export class SyntaxError extends NokogiriSyntaxError {
  static aggregate(errors: SyntaxError[]): SyntaxError | null {
    if (errors.length === 0) return null;
    if (errors.length === 1) return errors[0];

    const messages = ["Multiple errors encountered:"];
    for (const error of errors) {
      messages.push(error.toString());
    }
    return new this(messages.join("\n"));
  }

  readonly domain: number | null = null;
  readonly code: number | null = null;
  readonly level: number | null = null;
  readonly file: string | null = null;
  readonly line: number | null = null;
  readonly path: string | null = null;
  readonly str1: string | null = null;
  readonly str2: string | null = null;
  readonly str3: string | null = null;
  readonly int1: number | null = null;
  readonly column: number | null = null;

  isNone(): boolean {
    return this.level === 0;
  }

  isWarning(): boolean {
    return this.level === 1;
  }

  isError(): boolean {
    return this.level === 2;
  }

  isFatal(): boolean {
    return this.level === 3;
  }

  override toString(): string {
    const message = super.toString().replace(/\r\n$|[\r\n]$/, "");
    return [this.locationToS(), this.levelToS(), message].filter((s) => s != null).join(": ");
  }

  /** @internal */
  private levelToS(): string | null {
    switch (this.level) {
      case 3:
        return "FATAL";
      case 2:
        return "ERROR";
      case 1:
        return "WARNING";
    }
    return null;
  }

  /** @internal */
  private isNilOrZero(attribute: number | null): boolean {
    return attribute == null || attribute === 0;
  }

  /** @internal */
  private locationToS(): string | null {
    if (this.isNilOrZero(this.line) && this.isNilOrZero(this.column)) return null;

    return `${this.line ?? ""}:${this.column ?? ""}`;
  }
}

XML.SyntaxError = SyntaxError;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export interface LibxmlStructuredErrorHandlerState {
  userData: number;
  handler: number;
}

const errorLists = new Map<number, SyntaxError[]>();
let errorListIndex = 0;
const cHandlers = new Map<typeof nokoErrorArrayPusher, number>();

/** @internal */
function nokoStructuredErrorFuncSave(handlerState: LibxmlStructuredErrorHandlerState): void {
  const libxml = Nokogiri.LibXml2!;
  handlerState.userData = libxml.getValue(libxml.__xmlStructuredErrorContext(), "*");
  handlerState.handler = libxml.getValue(libxml.__xmlStructuredError(), "*");
}

/** @internal */
export function nokoStructuredErrorFuncSaveAndSet(
  handlerState: LibxmlStructuredErrorHandlerState,
  userData: SyntaxError[] | null,
  handler: typeof nokoErrorArrayPusher | null,
): void {
  const libxml = Nokogiri.LibXml2!;
  nokoStructuredErrorFuncSave(handlerState);
  if (userData === null || handler === null) {
    libxml.xmlSetStructuredErrorFunc(0, 0);
    return;
  }
  const [cHandler, cUserData] = nokoErrorList(userData, handler);
  libxml.xmlSetStructuredErrorFunc(cUserData, cHandler);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function nokoErrorList(
  userData: SyntaxError[],
  handler: typeof nokoErrorArrayPusher,
): [cHandler: number, cUserData: number] {
  if (!cHandlers.has(handler)) {
    cHandlers.set(handler, Nokogiri.LibXml2!.addFunction(handler, "vii"));
  }
  errorLists.set(++errorListIndex, userData);
  return [cHandlers.get(handler)!, errorListIndex];
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function nokoErrorListFree(cUserData: number): void {
  errorLists.delete(cUserData);
}

/** @internal */
export function nokoStructuredErrorFuncRestore(
  handlerState: LibxmlStructuredErrorHandlerState,
): void {
  const libxml = Nokogiri.LibXml2!;
  nokoErrorListFree(libxml.getValue(libxml.__xmlStructuredErrorContext(), "*"));
  libxml.xmlSetStructuredErrorFunc(handlerState.userData, handlerState.handler);
}

/** @internal */
export function nokoErrorArrayPusher(ctx: number, error: number): void {
  const list = errorLists.get(ctx)!;
  list.push(nokoXmlSyntaxErrorWrap(error));
}

/** @internal */
export function nokoXmlSyntaxErrorWrap(error: number): SyntaxError {
  const libxml = Nokogiri.LibXml2!;
  const { XmlErrorStruct } = libxml;
  const rbstrOrQnil = (str: number): string | null => (str ? libxml.UTF8ToString(str) : null);

  const klass = XmlErrorStruct.domain(error) === 12 ? XML.XPath.SyntaxError : SyntaxError;

  const e = new klass(rbstrOrQnil(XmlErrorStruct.message(error)) ?? undefined);

  return Object.assign(e, {
    domain: XmlErrorStruct.domain(error),
    code: XmlErrorStruct.code(error),
    level: XmlErrorStruct.level(error),
    file: rbstrOrQnil(XmlErrorStruct.file(error)),
    line: XmlErrorStruct.line(error),
    path: libxml.xmlGetNodePath(XmlErrorStruct.node(error)),
    str1: rbstrOrQnil(XmlErrorStruct.str1(error)),
    str2: rbstrOrQnil(XmlErrorStruct.str2(error)),
    str3: rbstrOrQnil(XmlErrorStruct.str3(error)),
    int1: XmlErrorStruct.int1(error),
    column: XmlErrorStruct.int2(error),
  });
}
