import { STDERR } from "@blazetrails/ruby-compat/io";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { sprintf } from "@blazetrails/ruby-compat/kernel-format";
import type { Node } from "./node.js";

export type ErrorHandler = (error: Error) => void;

export class Error extends StandardError {
  static readonly NONE = 0;
  static readonly WARNING = 1;
  static readonly ERROR = 2;
  static readonly FATAL = 3;

  static readonly NO_ERROR = 0;
  static readonly PARSER = 1;
  static readonly TREE = 2;
  static readonly NAMESPACE = 3;
  static readonly DTD = 4;
  static readonly HTML = 5;
  static readonly MEMORY = 6;
  static readonly OUTPUT = 7;
  static readonly IO = 8;
  static readonly FTP = 9;
  static readonly HTTP = 10;
  static readonly XINCLUDE = 11;
  static readonly XPATH = 12;
  static readonly XPOINTER = 13;
  static readonly REGEXP = 14;
  static readonly DATATYPE = 15;
  static readonly SCHEMASP = 16;
  static readonly SCHEMASV = 17;
  static readonly RELAXNGP = 18;
  static readonly RELAXNGV = 19;
  static readonly CATALOG = 20;
  static readonly C14N = 21;
  static readonly XSLT = 22;
  static readonly VALID = 23;
  static readonly CHECK = 24;
  static readonly WRITER = 25;
  static readonly MODULE = 26;
  static readonly I18N = 27;
  static readonly SCHEMATRONV = 28;

  static readonly DOMAIN_CODE_MAP: Map<number, string> = (
    [
      "NO_ERROR",
      "PARSER",
      "TREE",
      "NAMESPACE",
      "DTD",
      "HTML",
      "MEMORY",
      "OUTPUT",
      "IO",
      "FTP",
      "HTTP",
      "XINCLUDE",
      "XPATH",
      "XPOINTER",
      "REGEXP",
      "DATATYPE",
      "SCHEMASP",
      "SCHEMASV",
      "RELAXNGP",
      "RELAXNGV",
      "CATALOG",
      "C14N",
      "XSLT",
      "VALID",
      "CHECK",
      "WRITER",
      "MODULE",
      "I18N",
      "SCHEMATRONV",
    ] as const
  ).reduce((hash, code) => {
    if (code in Error) hash.set(Error[code], code);
    return hash;
  }, new Map<number, string>());

  static readonly ERROR_CODE_MAP: Map<number, string> = new Map(
    Object.entries(Error)
      .filter(
        ([code, value]) =>
          typeof value === "number" &&
          ![...Error.DOMAIN_CODE_MAP.values()].includes(code) &&
          !["NONE", "WARNING", "ERROR", "FATAL"].includes(code),
      )
      .map(([code, value]) => [value as number, code]),
  );

  code: number | null = null;
  domain: number | null = null;
  level: number | null = null;
  file: string | null = null;
  line: number | null = null;
  str1: string | null = null;
  str2: string | null = null;
  str3: string | null = null;
  int1: number | null = null;
  int2: number | null = null;
  ctxt: null = null;
  node: Node | null = null;

  private static _handler: ErrorHandler | null = null;

  static readonly VERBOSE_HANDLER: ErrorHandler = (error) => {
    STDERR.write(error.toString() + "\n");
    STDERR.flush();
  };

  static readonly QUIET_HANDLER: ErrorHandler = (_error) => {};

  static getHandler(): ErrorHandler | null {
    return Error._handler;
  }

  static setHandler(block?: ErrorHandler): typeof Error {
    if (block == null) throw new RuntimeError("No block given");
    Error._handler = block;
    return this;
  }

  static resetHandler(): typeof Error {
    Error._handler = null;
    return this;
  }

  isEql(other: Error): boolean {
    try {
      return (
        this.code === other.code &&
        this.domain === other.domain &&
        this.message === other.message &&
        this.level === other.level &&
        this.file === other.file &&
        this.line === other.line &&
        this.str1 === other.str1 &&
        this.str2 === other.str2 &&
        this.str3 === other.str3 &&
        this.int1 === other.int1 &&
        this.int2 === other.int2 &&
        this.ctxt === other.ctxt &&
        this.node === other.node
      );
    } catch {
      return false;
    }
  }

  levelToS(): string | null {
    switch (this.level) {
      case Error.NONE:
        return "";
      case Error.WARNING:
        return "Warning:";
      case Error.ERROR:
        return "Error:";
      case Error.FATAL:
        return "Fatal error:";
    }
    return null;
  }

  domainToS(): string {
    return (this.domain == null ? undefined : Error.DOMAIN_CODE_MAP.get(this.domain)) ?? "";
  }

  codeToS(): string {
    return (this.code == null ? undefined : Error.ERROR_CODE_MAP.get(this.code)) ?? "";
  }

  override toString(): string {
    let msg: string | null = super.toString();
    msg = msg != null ? msg.trim() : "";

    if (this.line != null) {
      return sprintf("%s %s at %s:%d.", this.levelToS(), msg, this.file, this.line);
    } else {
      return sprintf("%s %s.", this.levelToS(), msg);
    }
  }
}

/** @internal */
export interface XmlError {
  message?: string | null;
  level: number;
  file?: string | null;
  line?: number | null;
}

/** @internal */
export function rxmlErrorWrap(xerror: XmlError): Error {
  let result: Error;

  if (xerror.message != null) result = new Error(xerror.message);
  else result = new Error();

  result.level = xerror.level;

  if (xerror.file != null) result.file = xerror.file;
  if (xerror.line != null && xerror.line !== 0) result.line = xerror.line;

  return result;
}

/** @internal */
export function structuredErrorFunc(xerror: XmlError): void {
  const error = rxmlErrorWrap(xerror);
  const block = Error.getHandler();

  if (block != null) {
    block(error);
  }
}

/** @internal */
export function rxmlRaise(xerror: XmlError): never {
  const error = rxmlErrorWrap(xerror);
  throw error;
}

Error.setHandler(Error.VERBOSE_HANDLER);
