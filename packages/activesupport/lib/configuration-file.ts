import { File } from "@blazetrails/ruby-compat/file";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { Binding } from "@blazetrails/ruby-compat/variable";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Psych } from "@blazetrails/ruby-compat/psych";
import { parse as tseParse } from "@blazetrails/tse-compiler";
import "./constants.excluded.generated.js";

export class FormatError extends StandardError {}

FormatError.prototype.name = "ActiveSupport::ConfigurationFile::FormatError";

export class ConfigurationFile {
  private content: string;
  private contentPath: string;

  constructor(contentPath: string | Pathname) {
    this.contentPath = String(contentPath);
    this.content = this.read(contentPath);
  }

  /** @missingRailsCall load — PERMANENT */
  static parse(
    contentPath: string | Pathname,
    options: { context?: Binding; [option: string]: unknown } = {},
  ): unknown {
    return new ConfigurationFile(contentPath).parse(options);
  }

  /** @missingRailsCall load — PERMANENT */
  parse({ context, ...options }: { context?: Binding; [option: string]: unknown } = {}): unknown {
    const source = this.content.includes("<%") ? this.render(context) : this.content;
    try {
      if (source === this.content) {
        const loaded = Psych.unsafeLoadFile(this.contentPath, options);
        return loaded != null && loaded !== false ? loaded : {};
      } else {
        const loaded = Psych.unsafeLoad(source, options);
        return loaded != null && loaded !== false ? loaded : {};
      }
    } catch (error: unknown) {
      if (!(error instanceof Psych.SyntaxError)) throw error;
      throw new RuntimeError(
        `YAML syntax error occurred while parsing ${this.contentPath}. ` +
          `Please note that YAML must be consistently indented using spaces. Tabs are not allowed. ` +
          `Error: ${error.message}`,
      );
    }
  }

  private read(contentPath: string | Pathname): string {
    const content = File.read(String(contentPath));
    if (content.includes("\u00A0")) {
      console.warn(
        `${contentPath} contains invisible non-breaking spaces, you may want to remove those`,
      );
    }
    return content;
  }

  private render(context?: Binding): string {
    const { nodes } = tseParse(this.content, false, true);
    let body = 'let __out = "";\n';
    for (const node of nodes) {
      switch (node.kind) {
        case "text":
          body += `__out += ${JSON.stringify(node.value)};\n`;
          break;
        case "expr":
        case "rawExpr":
          body += `__out += String((${node.value}) ?? "");\n`;
          break;
        case "code":
        case "blockExpr":
          body += `${node.value}\n`;
          break;
      }
    }
    body += `return __out;\n//# sourceURL=${this.contentPath}\n`;
    const template = new Function(
      "__receiver",
      "__topLevel",
      `with (__topLevel) with (__receiver) {\n${body}}`,
    ) as (receiver: object, topLevel: object) => string;
    return context ? template(context.receiver, TopLevel) : template({}, TopLevel);
  }

  static FormatError = FormatError;
}
