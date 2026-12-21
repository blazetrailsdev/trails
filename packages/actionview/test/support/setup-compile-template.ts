import { beforeAll } from "vitest";
import { onLoad } from "@blazetrails/activesupport";
import { LoadError } from "@blazetrails/ruby-compat";
import type { setTemplateCompiler } from "../../lib/template.js";

type TemplateCompiler = Parameters<typeof setTemplateCompiler>[0];

export let shippedTemplateCompiler: TemplateCompiler;
let templateCompilerSet: Promise<void> | undefined;

onLoad("action_view", () => {
  templateCompilerSet = import("../../lib/template.js").then(({ setTemplateCompiler: set }) => {
    shippedTemplateCompiler = set(async (template, methodName, source, file) => {
      if (file) {
        try {
          return await shippedTemplateCompiler(template, methodName, source, file);
        } catch (error) {
          if (!(error instanceof LoadError)) throw error;
        }
      }
      return (await import("./compile-template.js")).compileTemplate(template, source);
    });
  });
});

beforeAll(async () => {
  await templateCompilerSet;
});
