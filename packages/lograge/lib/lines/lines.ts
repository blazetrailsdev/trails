import { rbToHashType } from "@blazetrails/ruby-compat/hash";
import { isPlainHash, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { Error, ParseError } from "./common.js";
import { Generator, type GenerateOptions } from "./generator.js";
import { Parser, type ParseOptions } from "./parser.js";
import { VERSION } from "./version.js";

type Proc = (result: unknown) => unknown;

type LinesParser = { parse(source: string, opts: ParseOptions): Record<string, unknown> };

type LinesGenerator = {
  generate(obj: Record<string, unknown>, opts: GenerateOptions): string;
};

type LinesIO = { write(string: string): unknown };

const _parseDefaultOptions: ParseOptions = {
  symbolizeNames: false,
};

const _generateDefaultOptions: GenerateOptions = {
  maxNesting: 4,
  maxBytesize: 2048,
};

let _parser: LinesParser = Parser;

let _generator: LinesGenerator = Generator;

export const Lines = {
  name: "Lines",
  /** @noRailsEquivalent PERMANENT */
  VERSION,
  Error,
  ParseError,
  Generator,
  Parser,

  get parseDefaultOptions(): ParseOptions {
    return _parseDefaultOptions;
  },

  get generateDefaultOptions(): GenerateOptions {
    return _generateDefaultOptions;
  },

  get parser(): LinesParser {
    return _parser;
  },

  set parser(parser: LinesParser) {
    _parser = parser;
  },

  get generator(): LinesGenerator {
    return _generator;
  },

  set generator(generator: LinesGenerator) {
    _generator = generator;
  },

  /** @missingRailsName toStr — PERMANENT */
  parse(source: string | { toStr(): string }, options: ParseOptions = {}): Record<string, unknown> {
    const opts = { ...Lines.parseDefaultOptions, ...options };
    return Lines.parser.parse(stringValue(source), opts);
  },

  /** @missingRailsName toHash — PERMANENT */
  generate(
    obj: Record<string, unknown> | { toHash(): object },
    options: GenerateOptions = {},
  ): string {
    const opts = { ...Lines.generateDefaultOptions, ...options };
    return Lines.generator.generate(rbToHashType(obj) as Record<string, unknown>, opts);
  },

  load(source: unknown, proc: Proc | null = null, options: ParseOptions = {}): unknown {
    if (rbObjRespondTo(source, "toStr")) {
      source = (source as { toStr(): string }).toStr();
    } else if (rbObjRespondTo(source, "toIo")) {
      source = (source as { toIo(): { read(): string } }).toIo().read();
    } else if (rbObjRespondTo(source, "read")) {
      source = (source as { read(): string }).read();
    }
    const result = Lines.parse(source as string, options);
    if (proc) Lines.recurseProc(result, proc);
    return result;
  },

  /** @internal */
  recurseProc(result: unknown, proc: Proc): void {
    if (Array.isArray(result)) {
      for (const x of result) Lines.recurseProc(x, proc);
      proc(result);
    } else if (isPlainHash(result)) {
      for (const [x, y] of Object.entries(result)) {
        Lines.recurseProc(x, proc);
        Lines.recurseProc(y, proc);
      }
      proc(result);
    } else {
      proc(result);
    }
  },

  dump(
    obj: Record<string, unknown>,
    anIO: LinesIO | { toIo(): LinesIO } | number | null = null,
    limit: number | null = null,
  ): unknown {
    if (anIO != null && limit == null) {
      if (rbObjRespondTo(anIO, "toIo")) anIO = (anIO as { toIo(): LinesIO }).toIo();
      if (!rbObjRespondTo(anIO, "write")) {
        limit = anIO as number;
        anIO = null;
      }
    }
    const opts: GenerateOptions = {};
    if (limit != null) opts.maxNesting = limit;
    const result = Lines.generate(obj, opts);
    if (anIO != null) {
      (anIO as LinesIO).write(result);
      return anIO;
    } else {
      return result;
    }
  },
};
