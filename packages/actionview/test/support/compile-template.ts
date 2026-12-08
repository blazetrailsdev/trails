import {
  chainLineMappings,
  decodeLineMappings,
  templateStack,
  transpileTse,
  tseHandlerScope,
  virtualizeHandler,
  virtualizeTseWithDeltas,
} from "@blazetrails/trails-tsc";
import { chomp, htmlSafe, isPresent, presence, TopLevel } from "@blazetrails/activesupport";
import * as RubyCompat from "@blazetrails/ruby-compat";
import { Encoding } from "@blazetrails/ruby-compat";
import { OutputBuffer } from "../../lib/buffers.js";
import { WrongEncodingError } from "../../lib/template/error.js";
import { TSE } from "../../lib/template/handlers/tse.js";
import type { Base } from "../../lib/base.js";
import type { Template } from "../../lib/template.js";

type StandIn = (
  context: unknown,
  locals: Record<string, unknown>,
  block?: (...name: Parameters<Base["_layoutFor"]>) => unknown,
) => unknown;

export async function compileTemplate(
  template: Template,
  source: string,
): Promise<{ default: StandIn }> {
  const { ts, mappings } =
    template.handler instanceof TSE
      ? virtualizeTseWithDeltas(template.handler.stripTrailingNewlines ? chomp(source) : source, {
          view: "any",
          localsSignature: template.strictLocalsBang(),
          ...tseHandlerScope(template),
        })
      : virtualizeHandler(handlerCode(template, source), source);
  const { outputText, sourceMapText } = transpileTse(ts);
  const chained = chainLineMappings(
    decodeLineMappings((JSON.parse(sourceMapText) as { mappings: string }).mappings),
    mappings,
  );
  const url = `tse-template-${++compiled}`;
  const exports: { default?: StandIn } = {};
  new Function(
    "exports",
    "require",
    `${outputText.replace(/^\/\/# sourceMappingURL=.*$/mu, "")}\n//# sourceURL=${url}`,
  )(exports, (id: string) => MODULES[id]);
  const render = exports.default!;
  return {
    default: async function (this: unknown, ...args: Parameters<StandIn>) {
      try {
        return await render.apply(this, args);
      } catch (error) {
        if (error instanceof Error && error.stack) {
          error.stack = templateStack(error.stack, url, chained, template.identifier);
        }
        throw error;
      }
    },
  };
}

function handlerCode(template: Template, source: string): string {
  const code = template.handler.call(template, source);
  if (/\p{Surrogate}/u.test(code)) throw new WrongEncodingError(code, Encoding.defaultInternal);
  return code;
}

let compiled = 0;

const MODULES: Record<string, unknown> = {
  "@blazetrails/actionview": { OutputBuffer, TopLevel },
  "@blazetrails/activesupport": { htmlSafe, isPresent, presence },
  "@blazetrails/ruby-compat": RubyCompat,
};
