import {
  chainLineMappings,
  decodeLineMappings,
  templateStack,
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

const MODULE_HEADER = "export default function (exports, require) {\n";

function blobUrl(js: string): string {
  return URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
}

export function installTemplateCompiler(moduleUrl: (js: string) => string = blobUrl): void {
  setTemplateCompiler(async (template: Template, _methodName, source) => {
    try {
      return await compile(template, source, moduleUrl);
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

type StandIn = (...args: unknown[]) => unknown;

async function compile(
  template: Template,
  source: string,
  moduleUrl: (js: string) => string,
): Promise<{ default: never }> {
  const { ts, mappings } =
    template.handler instanceof TSE
      ? virtualizeTseWithDeltas(tseSource(template.handler, source), tseScope(template))
      : virtualizeHandler(template.handler.call(template, source), source);
  const { outputText, sourceMapText } = transpileTse(ts);
  const chained = chainLineMappings(
    decodeLineMappings((JSON.parse(sourceMapText) as { mappings: string }).mappings),
    mappings,
  );
  const url = moduleUrl(
    `${MODULE_HEADER}${outputText.replace(/^\/\/# sourceMappingURL=.*$/mu, "")}\n}`,
  );
  const exports: { default?: StandIn } = {};
  try {
    const loaded = (await import(url)) as {
      default: (exports: object, require: (id: string) => unknown) => void;
    };
    loaded.default(exports, (id: string) => MODULES[id]);
  } finally {
    URL.revokeObjectURL(url);
  }
  const render = exports.default!;
  return {
    default: async function (this: unknown, ...args: unknown[]) {
      try {
        return await render.apply(this, args);
      } catch (error) {
        if (error instanceof Error && error.stack) {
          error.stack = templateStack(
            error.stack,
            url,
            chained,
            template.identifier,
            MODULE_HEADER.split("\n").length,
          );
        }
        throw error;
      }
    } as never,
  };
}
