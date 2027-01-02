import { File, framework, sibling } from "./sibling.js";

export const loadSchemaTsParser = () =>
  sibling(
    "activerecord-cli/lib/tsc-wrapper/schema-ts-parser.ts",
    "@blazetrails/activerecord-cli/schema-ts-parser",
  ) as Promise<typeof import("@blazetrails/activerecord-cli/schema-ts-parser")>;

export async function schemaTsParserSource(): Promise<string> {
  const source = "../../activerecord-cli/lib/tsc-wrapper/schema-ts-parser.ts";
  const file = decodeURIComponent(new URL(source, import.meta.url).pathname);
  if (await File.isFileAsync(file)) return File.readAsync(file);
  const published = import.meta.resolve("@blazetrails/activerecord-cli/schema-ts-parser");
  return File.readAsync(decodeURIComponent(new URL(published).pathname));
}

export const loadActiveSupport = () =>
  framework("activesupport").catch(() =>
    sibling("activesupport/lib/index.ts", "@blazetrails/activesupport"),
  ) as Promise<typeof import("@blazetrails/activesupport")>;
