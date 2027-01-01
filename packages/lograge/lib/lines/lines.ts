import { eachPair } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, isPlainHash, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Error, ParseError } from "./common.js";
import { Generator, type GenerateOptions } from "./generator.js";
import { Parser, type ParseOptions } from "./parser.js";
import { VERSION } from "./version.js";

type Proc = (result: unknown) => unknown;

type ToHash = { toHash(): Record<string, unknown> };

type LinesParser = { parse(source: string, opts: ParseOptions): Record<string, unknown> };

type LinesGenerator = {
  generate(obj: Record<string, unknown> | Map<unknown, unknown>, opts: GenerateOptions): string;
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

  parse(source: string | { toStr(): string }, options: ParseOptions = {}): Record<string, unknown> {
    const opts = { ...Lines.parseDefaultOptions, ...options };
    return Lines.parser.parse(typeof source === "string" ? source : source.toStr(), opts);
  },

  generate(
    obj: Record<string, unknown> | Map<unknown, unknown> | ToHash,
    options: GenerateOptions = {},
  ): string {
    const opts = { ...Lines.generateDefaultOptions, ...options };
    return Lines.generator.generate(
      isPlainHash(obj) || obj instanceof Map ? obj : (obj as ToHash).toHash(),
      opts,
    );
  },

  load(source: unknown, proc: Proc | null = null, options: ParseOptions = {}): unknown {
    if (rbObjRespondTo(source, "toStr")) {
      source = typeof source === "string" ? source : (source as { toStr(): string }).toStr();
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
    } else if (isPlainHash(result) || result instanceof Map) {
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- result may be a Hash (Map)
      eachPair(result as Record<string, unknown>, (x, y) => {
        Lines.recurseProc(x, proc);
        Lines.recurseProc(y, proc);
      });
      proc(result);
    } else {
      proc(result);
    }
  },

  dump(
    obj: Record<string, unknown> | Map<unknown, unknown> | ToHash,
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

constSet(Lines, "VERSION", VERSION);
constSet(TopLevel, "Lines", Lines);
