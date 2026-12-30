import { parseRuby, type RubyFile } from "./app-compare.js";
import { loadGemRegistry, parseLockfile } from "./deps.js";
import type { App } from "./load-config.js";
import { NON_LITERAL } from "./models.js";
import { ParityError } from "./parity-error.js";
import { File, globFiles } from "./sibling.js";

export interface RailsVersion {
  app: string | null;
  ported: string;
  loadDefaults?: string | null;
}

export const APPLICATION = "config/application.rb";

export const FRAMEWORK_DEFAULTS = /(^|\/)config\/initializers\/new_framework_defaults_[^/]*\.rb$/;

const minorOf = (version: string): string => version.split(".").slice(0, 2).join(".");

function compareMinor(a: string, b: string): number {
  const [[major, minor = 0], [other, otherMinor = 0]] = [a, b].map((v) => v.split(".").map(Number));
  return major - other || minor - otherMinor;
}

export async function readRails(
  { rubyRoot, levels }: Pick<App, "rubyRoot" | "levels">,
  extracted?: RubyFile,
): Promise<RailsVersion> {
  const read = async (name: string): Promise<string | undefined> => {
    const file = File.join(rubyRoot, name);
    return (await File.isFileAsync(file)) ? File.readAsync(file) : undefined;
  };
  const { gems } = parseLockfile((await read("Gemfile.lock")) ?? "");
  const app = (gems.get("rails") ?? gems.get("railties"))?.version ?? null;
  const ported = (await loadGemRegistry()).ported.rails.version!;
  const source = await read(APPLICATION);
  if (source === undefined) return { app, ported };
  try {
    const { [APPLICATION]: parsed } = extracted
      ? { [APPLICATION]: extracted }
      : await parseRuby(levels, { [APPLICATION]: ["config", source] });
    return { app, ported, loadDefaults: parsed.loadDefaults ?? null };
  } catch (error) {
    if (!(error instanceof ParityError)) throw error;
    console.error(`${APPLICATION} is not read: ${error.message}`);
    return { app, ported, loadDefaults: NON_LITERAL };
  }
}

export async function railsLines(
  { rubyRoot }: Pick<App, "rubyRoot">,
  { app, ported, loadDefaults }: RailsVersion,
): Promise<string[]> {
  const files = await globFiles(rubyRoot, "config/initializers/new_framework_defaults_*.rb");
  const rest = files.length > 0 ? [`  unfinished Rails upgrade: ${files.join(", ")}`] : [];
  const trails = `and trails ports ${minorOf(ported)}`;
  const gap = app === null ? 0 : compareMinor(app, ported);
  if (gap > 0) {
    const line = `Rails: this app is on ${app}, ${trails}. This release of trails does not port that Rails version yet.`;
    return [line, ...rest];
  }
  const isUnknown = loadDefaults === NON_LITERAL;
  const isOld = loadDefaults && !isUnknown && compareMinor(loadDefaults, ported) < 0;
  const old = isOld ? `load_defaults ${loadDefaults}` : loadDefaults === null && "no load_defaults";
  const unknown = "load_defaults could not be read, ";
  if (gap === 0 && !old) return [...(isUnknown ? [`Rails: ${unknown}${trails}.`] : []), ...rest];
  const behind = gap < 0 ? `is on ${app}${old ? ` with ${old}` : ""}` : `has ${String(old)}`;
  const line = `Rails: this app ${behind}, ${isUnknown ? unknown : ""}${trails}. Upgrade the Rails app first.`;
  return [line, ...rest];
}

export async function printRails(app: App, extracted?: RubyFile): Promise<void> {
  for (const line of await railsLines(app, await readRails(app, extracted))) console.log(line);
}
