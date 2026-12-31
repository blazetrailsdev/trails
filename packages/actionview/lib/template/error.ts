import { ActionView } from "../namespaces.js";
import { isPresent, SyntaxErrorProxy, symbolizeKeys } from "@blazetrails/activesupport";
import { Correctable, Jaro } from "@blazetrails/did-you-mean";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { Encoding } from "@blazetrails/ruby-compat/encoding";
import {
  excBacktrace,
  excBacktraceLocations,
  type Location,
} from "@blazetrails/ruby-compat/backtrace-location";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { TemplatePath } from "../template-path.js";
import type { Template } from "../template.js";

export class ActionViewError extends StandardError {
  constructor(message?: string) {
    super(message);
    this.name = "ActionView::ActionViewError";
  }
}

export class EncodingError extends StandardError {
  constructor(message?: string) {
    super(message);
    this.name = "ActionView::EncodingError";
  }
}

export class WrongEncodingError extends EncodingError {
  constructor(string: string, encoding: Encoding | string | null) {
    super(
      `Your template was not saved as valid ${encoding ?? ""}. Please ` +
        `either specify ${encoding ?? ""} as the encoding for your template ` +
        "in your text editor, or mark the template with its " +
        "encoding by inserting the following as the first line " +
        "of the template:\n\n# encoding: <name of correct encoding>.\n\n" +
        `The source of your template was:\n\n${string}`,
    );
    this.name = "ActionView::WrongEncodingError";
  }
}

export class StrictLocalsError extends ArgumentError {
  constructor(argumentError: Error, template: { shortIdentifier: string }) {
    const message = argumentError.message
      .replaceAll("unknown keyword:", "unknown local:")
      .replaceAll("missing keyword:", "missing local:")
      .replaceAll("no keywords accepted", "no locals accepted")
      .concat(` for ${template.shortIdentifier}`);
    super(message);
    this.name = "ActionView::StrictLocalsError";
  }
}

export class Result {
  constructor(
    readonly path: string,
    readonly score: number,
  ) {}
}

export class Results {
  static Result = Result;

  private readonly size: number;
  private readonly results: Result[] = [];

  constructor(size: number) {
    this.size = size;
  }

  toA(): string[] {
    return this.results.map((r) => r.path);
  }

  shouldRecord(score: number): boolean {
    if (this.results.length < this.size) {
      return true;
    } else {
      return score < this.results[this.results.length - 1].score;
    }
  }

  add(path: string, score: number): void {
    if (this.shouldRecord(score)) {
      this.results.push(new Result(path, score));
      this.results.sort((a, b) => a.score - b.score);
      if (this.results.length > this.size) this.results.pop();
    }
  }
}

type MissingTemplatePath =
  { allTemplatePaths?(): readonly TemplatePath[]; toString(): string } | null | undefined;

export class MissingTemplate extends ActionViewError {
  static {
    include(this, Correctable);
  }

  static Results = Results;

  readonly path: string;
  readonly paths: Iterable<MissingTemplatePath>;
  readonly prefixes: string[];
  readonly partial: boolean;

  constructor(
    paths: Iterable<MissingTemplatePath>,
    path: string,
    prefixes: string | readonly string[] | null,
    partial: boolean,
    details: unknown,
    ..._args: unknown[]
  ) {
    if (partial && isPresent(path)) {
      path = path.replace(/([^/]+)$/, "_$1");
    }

    const arrayPrefixes =
      prefixes == null ? [] : typeof prefixes === "string" ? [prefixes] : [...prefixes];
    let templateType: string;
    if (partial) {
      templateType = "partial";
    } else if (/layouts/i.test(path)) {
      templateType = "layout";
    } else {
      templateType = "template";
    }

    const searchedPaths = arrayPrefixes.map((prefix) => [prefix, path].join("/"));

    let out = `Missing ${templateType} ${searchedPaths.join(", ")} with ${rbInspect(symbolizeKeys(details as Record<string, unknown>))}.\n\nSearched in:\n`;
    out += Array.from(paths)
      .filter((p) => p != null)
      .map((p) => `  * ${rbInspect(String(p))}\n`)
      .join("");
    super(out);
    this.name = "ActionView::MissingTemplate";

    this.path = path;
    this.paths = paths;
    this.prefixes = arrayPrefixes;
    this.partial = partial;
  }

  get corrections(): string[] {
    const all = Array.from(this.paths).flatMap((p) => p?.allTemplatePaths?.() ?? []);
    let candidates = all.filter((c, i) => all.findIndex((other) => other.eql(c)) === i);

    if (this.partial) {
      candidates = candidates.filter((c) => c.partial);
    } else {
      candidates = candidates.filter((c) => !c.partial);
    }

    const filesByDir: Record<string, string[]> = {};
    for (const file of candidates) (filesByDir[file.prefix] ??= []).push(file.toString());
    for (const [dirname, files] of Object.entries(filesByDir)) {
      filesByDir[dirname] = files.map((file) => File.basename(file));
    }

    if (this.prefixes.some((prefix) => filesByDir[prefix]?.includes(this.path))) {
      return [];
    }

    const distances = new Map<string, number>();
    const cachedDistance = (a: string, b: string): number => {
      const key = `${a}\0${b}`;
      if (!distances.has(key)) distances.set(key, -Jaro.distance(a, b));
      return distances.get(key)!;
    };

    const results = new Results(6);

    const dirWeights = Object.keys(filesByDir).map(
      (dirname) =>
        [
          dirname,
          Math.min(...this.prefixes.map((prefix) => cachedDistance(prefix, dirname))),
        ] as const,
    );
    for (const [dirname, dirweight] of dirWeights.sort((a, b) => a[1] - b[1])) {
      if (!results.shouldRecord(dirweight - 1.0)) continue;

      const files = filesByDir[dirname];

      for (const file of files) {
        const fileweight = cachedDistance(this.path, file);
        const score = dirweight + fileweight;

        results.add(File.join(dirname, file), score);
      }
    }

    if (this.partial) {
      return results.toA().map((res) => res.replace(/_([^/]+)$/, "$1"));
    } else {
      return results.toA();
    }
  }
}

export class TemplateError extends ActionViewError {
  static readonly SOURCE_CODE_RADIUS = 3;

  declare cause: Error;
  readonly template: Template | string;
  private subTemplates?: Template[];
  private _lineNumber?: string | null;

  constructor(template: Template | string, errinfo: Error) {
    super(errinfo.message);
    this.name = "ActionView::Template::Error";
    this.cause = errinfo;
    if (this.cause instanceof SyntaxError) {
      this.cause = new SyntaxErrorProxy(this.cause);
    }
    this.template = template;
  }

  backtrace(): string[] | null {
    return excBacktrace(this.cause);
  }

  backtraceLocations(): Location[] | null {
    return excBacktraceLocations(this.cause);
  }

  fileName(): string {
    return (this.template as Template).identifier;
  }

  subTemplateMessage(): string {
    if (this.subTemplates) {
      return "Trace of template inclusion: " + this.subTemplates.map((t) => t.inspect()).join(", ");
    }
    return "";
  }

  sourceExtract(indentation = 0): string[] {
    let num: string | number | null = this.lineNumber();
    if (num == null) return [];
    num = Number(num);

    let sourceCode = (this.template as Template).encodeBang().split("\n");

    const startOnLine = Math.max(num - TemplateError.SOURCE_CODE_RADIUS - 1, 0);
    const endOnLine = Math.min(num + TemplateError.SOURCE_CODE_RADIUS - 1, sourceCode.length);

    const indent = String(endOnLine).length + indentation;
    if (startOnLine > sourceCode.length) return [];
    sourceCode = sourceCode.slice(startOnLine, endOnLine + 1);

    return this.formattedCodeFor(sourceCode, startOnLine, indent);
  }

  subTemplateOf(templatePath: Template): void {
    this.subTemplates ??= [];
    this.subTemplates.push(templatePath);
  }

  lineNumber(): string | null {
    if (this._lineNumber != null) return this._lineNumber;
    this._lineNumber = null;
    const fileName = this.fileName();
    if (fileName != null) {
      const regexp = new RegExp(`${regexpEscape(File.basename(fileName))}:(\\d+)`);
      const match =
        regexp.exec(this.message) ??
        this.backtrace()!
          .map((line) => regexp.exec(line))
          .find((m) => m !== null);
      if (match) this._lineNumber = match[1];
    }
    return this._lineNumber;
  }

  annotatedSourceCode(): string[] {
    return this.sourceExtract(4);
  }

  private sourceLocation(): string {
    const lineNumber = this.lineNumber();
    return (lineNumber != null ? `on line #${lineNumber} of ` : "in ") + this.fileName();
  }

  private formattedCodeFor(sourceCode: string[], lineCounter: number, indent: number): string[] {
    return sourceCode.map((line) => {
      lineCounter += 1;
      return `${String(lineCounter).padStart(indent)}: ${line}`;
    });
  }
}

export class SyntaxErrorInTemplate extends TemplateError {
  private readonly offendingCodeString: string;

  constructor(template: Template, offendingCodeString: string, original: Error) {
    super(template, original);
    this.offendingCodeString = offendingCodeString;
    this.name = "ActionView::SyntaxErrorInTemplate";
    if (template instanceof ActionView.Template.Inline) {
      this.message = `Encountered a syntax error while rendering template: check ${this.offendingCodeString}\n`;
    } else {
      this.message = `Encountered a syntax error while rendering template located at: ${template.shortIdentifier}`;
    }
  }

  override annotatedSourceCode(): string[] {
    return this.offendingCodeString.split("\n").map((line, i) => {
      const indentation = " ".repeat(4);
      return `${i + 1}:${indentation}${line}`;
    });
  }
}

ActionView.ActionViewError = ActionViewError;
ActionView.EncodingError = EncodingError;
ActionView.WrongEncodingError = WrongEncodingError;
ActionView.StrictLocalsError = StrictLocalsError;
ActionView.MissingTemplate = MissingTemplate;
ActionView.SyntaxErrorInTemplate = SyntaxErrorInTemplate;
