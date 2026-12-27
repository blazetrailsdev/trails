import type { FileResult, ItemResult, Kind } from "./app-compare.js";
import { rubyFileToTs } from "./conventions.js";
import { globOf } from "./levels.js";
import type { App } from "./load-config.js";
import { Dir, File } from "./sibling.js";

const HANDLERS = ["builder", "html", "jbuilder", "raw", "ruby"];
const FORMATS =
  /^(x?html|text|txt|js|css|ics|csv|vcf|vtt|md|markdown|png|jpe?g|gif|bmp|tiff?|svg|webp|pdf|xml|rss|atom|ya?ml|json|mpe?g|mp[34]|ogg|m4a|webm|otf|ttf|woff2?|zip|gz|turbo_stream|)$/;

const GEM_HANDLERS = ["arb", "haml", "jb", "liquid", "prawn", "rabl", "slim"];
const GEM_NAMES: Readonly<Record<string, string>> = { arb: "arbre", prawn: "prawn-rails" };

function templateToTs(template: string, extensions: Readonly<Record<string, string>>): string[] {
  const ext = File.extname(template).slice(1);
  const [, prefix, name, formats] = /^(_?)([^.+]*)(.*)$/.exec(File.basename(template, `.${ext}`))!;
  const path = rubyFileToTs(File.join(File.dirname(template), `${name}.rb`));
  const stem = File.join(File.dirname(path), `${prefix}${File.basename(path, ".ts")}${formats}`);
  if (Object.hasOwn(extensions, ext)) return [`${stem}.${extensions[ext]}`, `${stem}.ts`];
  const kept = ext === "" ? stem : `${stem}.${ext}`;
  if (FORMATS.test(ext)) return [kept, `${kept}.tse`, `${kept}.ts`];
  return [...(HANDLERS.includes(ext) ? [kept] : []), `${stem}.tse`, `${stem}.ts`];
}

function kindOf(template: string): Kind {
  if (File.basename(template).startsWith("_")) return "partial";
  return template.startsWith("app/views/layouts/") ? "layout" : "template";
}

export async function compareTemplates({ rubyRoot, tsRoot, levels }: App): Promise<FileResult[]> {
  const { extensions = {} } = levels.views;
  const found = await Promise.all(
    levels.views.paths.map((glob) => Dir.globAsync(globOf(glob), 0, { base: rubyRoot })),
  );
  const results: FileResult[] = [];
  for (const rubyFile of [...new Set(found.flat())].sort()) {
    const ext = File.extname(rubyFile).slice(1);
    if (ext === "rb" || !(await File.isFileAsync(File.join(rubyRoot, rubyFile)))) continue;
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
    const isRendered = ["erb", ...HANDLERS, ...Object.keys(extensions)].includes(ext);
    if (tsFile === null && !isRendered && !FORMATS.test(ext)) {
      item.status = "blocked";
      const isGem = GEM_HANDLERS.includes(ext);
      item.blocked = isGem ? `port of the ${GEM_NAMES[ext] ?? ext} gem` : "renderer for it";
    }
    results.push({ rubyFile, tsFile, surface: "api", items: [item], extra: [] });
  }
  return results;
}
