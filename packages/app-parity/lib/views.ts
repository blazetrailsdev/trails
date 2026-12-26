import type { FileResult, ItemResult, Kind } from "./app-compare.js";
import { rubyFileToTs } from "./conventions.js";
import type { App } from "./load-config.js";
import { Dir, File } from "./sibling.js";

const TEMPLATE_EXTENSIONS: Readonly<Record<string, readonly string[]>> = {
  erb: ["tse", "ts"],
  builder: ["builder", "tse", "ts"],
  jbuilder: ["jbuilder", "tse", "ts"],
};

export const UNRENDERED_GEMS: Readonly<Record<string, string>> = {
  haml: "haml",
  liquid: "liquid",
  mjml: "mjml-rails",
  rabl: "rabl",
  slim: "slim",
};

export function templateToTs(
  template: string,
  extensions: Readonly<Record<string, string>> = {},
): string[] {
  const [, prefix, name, formats] = /^(_?)([^.+]*)(.*)\.[^.]*$/.exec(File.basename(template))!;
  const ext = File.extname(template).slice(1);
  const path = rubyFileToTs(File.join(File.dirname(template), `${name}.rb`));
  const stem = File.join(File.dirname(path), `${prefix}${File.basename(path, ".ts")}${formats}`);
  const ported = Object.hasOwn(extensions, ext)
    ? [extensions[ext], "ts"]
    : (TEMPLATE_EXTENSIONS[ext] ?? ["tse", "ts"]);
  return ported.map((e) => `${stem}.${e}`);
}

function kindOf(template: string): Kind {
  if (File.basename(template).startsWith("_")) return "partial";
  return template.startsWith("app/views/layouts/") ? "layout" : "template";
}

export async function compareTemplates({
  rubyRoot,
  tsRoot,
  levels,
}: Pick<App, "rubyRoot" | "tsRoot" | "levels">): Promise<FileResult[]> {
  const { extensions = {} } = levels.views;
  const known = [TEMPLATE_EXTENSIONS, UNRENDERED_GEMS, extensions];
  const files = await Dir.globAsync("app/views/**/*", 0, { base: rubyRoot });
  const results: FileResult[] = [];
  for (const rubyFile of files.sort()) {
    const ext = File.extname(rubyFile).slice(1);
    if (!known.some((table) => Object.hasOwn(table, ext))) continue;
    let tsFile: string | null = null;
    for (const file of templateToTs(rubyFile, extensions)) {
      if (await File.isExistAsync(File.join(tsRoot, file))) {
        tsFile = file;
        break;
      }
    }
    const item: ItemResult = {
      name: File.basename(rubyFile),
      line: 1,
      kind: kindOf(rubyFile),
      status: tsFile === null ? "missing" : "matched",
    };
    if (tsFile === null && Object.hasOwn(UNRENDERED_GEMS, ext) && !Object.hasOwn(extensions, ext)) {
      item.status = "blocked";
      item.gem = UNRENDERED_GEMS[ext];
    }
    results.push({ rubyFile, tsFile, surface: "api", items: [item], extra: [] });
  }
  return results;
}
