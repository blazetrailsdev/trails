import type { FileResult, ItemResult, Kind } from "./app-compare.js";
import { FILTER_MACROS, filterName, matchFilters, type Filter } from "./controllers.js";
import { sublevelOf, type Sublevel } from "./levels.js";

const callbacks = (kinds: string, events: string): string[] =>
  kinds.split(" ").flatMap((kind) => events.split(" ").map((event) => `${kind}_${event}`));

export const JOB_MACROS: Readonly<Record<Sublevel, readonly string[]>> = {
  jobs: [
    ..."queue_as queue_with_priority retry_on discard_on after_discard".split(" "),
    ...callbacks("before after around", "enqueue perform"),
  ],
  mailers: ["layout", ...FILTER_MACROS, ...callbacks("before after around", "deliver")],
  channels: ["periodically", ...callbacks("before after on", "subscribe unsubscribe")],
};

export function jobItems(
  rubyFile: string,
  filters: readonly (Filter & { line: number })[],
  port: readonly Filter[],
  listed: object = {},
): ItemResult[] {
  const sublevel = sublevelOf("jobs", rubyFile)!;
  const kindOf = ({ macro, value }: Filter): Kind | undefined => {
    if (macro === "default") return sublevel === "mailers" ? "default" : undefined;
    if (value !== undefined) return sublevel === "channels" ? "stream" : undefined;
    const isOwn = JOB_MACROS[sublevel].includes(macro) && !Object.hasOwn(listed, macro);
    return isOwn ? "declaration" : undefined;
  };
  const own = filters.filter((f) => kindOf(f) !== undefined);
  const matched = matchFilters(own, port);
  return own.map((f, i) => ({
    name: filterName(f),
    line: f.line,
    kind: kindOf(f),
    status: matched[i] ? "matched" : "missing",
  }));
}

export function jobKind(rubyFile: string, owner: string, name: string, isAction = false): Kind {
  const sublevel = sublevelOf("jobs", rubyFile);
  if (!isAction || sublevel === "jobs" || /^(un)?subscribed$/.test(name)) return "method";
  return /(^|::)Connection$/.test(owner) ? "method" : "action";
}

export function linkMailerViews(results: readonly FileResult[]): void {
  const templates = results.filter((r) => r.rubyFile.startsWith("app/views/"));
  for (const { rubyFile, items } of results) {
    const mailer = /^app\/mailers\/(.+)\.rb$/.exec(rubyFile)?.[1];
    if (mailer === undefined) continue;
    for (const item of items.filter((i) => i.kind === "action")) {
      const prefix = `app/views/${mailer}/${item.name.split("#")[1]}.`;
      const rendered = templates.filter((r) => r.rubyFile.startsWith(prefix));
      if (rendered.length > 0) item.views = rendered;
    }
  }
}
