import {
  chainLineMappings,
  decodeLineMappings,
  transpileTse,
  tseHandlerScope,
  virtualizeHandler,
  virtualizeTseWithDeltas,
  type TseScope,
} from "@blazetrails/trails-tsc/plugins/tse";
import * as ActionView from "@blazetrails/actionview";
import { setTemplateCompiler } from "@blazetrails/actionview/template.js";
import { TSE } from "@blazetrails/actionview/template/handlers/tse.js";
import * as ActiveSupport from "@blazetrails/activesupport";
import { chomp } from "@blazetrails/activesupport";
// eslint-disable-next-line blazetrails/no-bare-ruby-compat-import
import * as RubyCompat from "@blazetrails/ruby-compat";
import { templateProblems } from "./template-problems.ts";

type Template = Parameters<Parameters<typeof setTemplateCompiler>[0]>[0];

const MODULES: Record<string, unknown> = {
  "@blazetrails/actionview": ActionView,
  "@blazetrails/activesupport": ActiveSupport,
  "@blazetrails/ruby-compat": RubyCompat,
};

let compiled = 0;

export function installTemplateCompiler(): void {
  setTemplateCompiler(async (template: Template, _methodName, source) => {
    try {
      return compile(template, source);
    } catch (e) {
      const [problem] =
        template.handler instanceof TSE
          ? templateProblems(tseSource(template.handler, source), "", tseScope(template))
          : [];
      const at = problem ? `:${problem.line}:${problem.column}` : "";
      const reason = e instanceof Error ? e.message : String(e);
      const error = new Error(`${template.identifier}${at} does not compile: ${reason}`);
      console.error(`${error.message}\nCheck the code inside its <% %> tags.`);
      throw error;
    }
  });
}

function tseSource(handler: TSE, source: string): string {
  return handler.stripTrailingNewlines ? chomp(source) : source;
}

function tseScope(template: Template): TseScope {
  return {
    view: "any",
    localsSignature: template.strictLocalsBang(),
    ...tseHandlerScope(template),
  };
}

const FUNCTION_HEADER_LINES = new Function("exports", "require", "/*body*/")
  .toString()
  .split("/*body*/")[0]
  .split("\n").length;

type StandIn = (...args: unknown[]) => unknown;

function compile(template: Template, source: string): { default: never } {
  const { ts, mappings } =
    template.handler instanceof TSE
      ? virtualizeTseWithDeltas(tseSource(template.handler, source), tseScope(template))
      : virtualizeHandler(template.handler.call(template, source), source);
  const { outputText, sourceMapText } = transpileTse(ts);
  const chained = chainLineMappings(
    decodeLineMappings((JSON.parse(sourceMapText) as { mappings: string }).mappings),
    mappings,
  );
  const url = `${template.identifier}?${++compiled}`;
  const exports: { default?: StandIn } = {};
  new Function(
    "exports",
    "require",
    `${outputText.replace(/^\/\/# sourceMappingURL=.*$/mu, "")}\n//# sourceURL=${url}`,
  )(exports, (id: string) => MODULES[id]);
  const render = exports.default!;
  const frames = new RegExp(`${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:(\\d+)(:\\d+)?`, "gu");
  const mapped = (error: unknown) => {
    if (!(error instanceof Error) || !error.stack) return error;
    error.stack = error.stack.replace(frames, (whole, line: string, column?: string) => {
      const jsLine = Number(line) - FUNCTION_HEADER_LINES;
      const jsColumn = Number(column?.slice(1) ?? 1) - 1;
      const m = chained.filter((c) => c.genLine === jsLine && (c.genCol ?? 0) <= jsColumn).at(-1);
      if (m === undefined) return whole;
      const tseColumn = (m.srcCol ?? 0) + jsColumn - (m.genCol ?? 0);
      return `${template.identifier}:${m.srcLine + 1}:${tseColumn + 1}`;
    });
    return error;
  };
  return {
    default: async function (this: unknown, ...args: unknown[]) {
      try {
        return await render.apply(this, args);
      } catch (error) {
        throw mapped(error);
      }
    } as never,
  };
}
