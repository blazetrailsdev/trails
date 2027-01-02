import ts from "typescript-5";
import { Mapper, RouteSet, RoutesInspector } from "@blazetrails/actionpack";
import { getPath } from "@blazetrails/ruby-compat";
import { OpenapiFormatter, openapiDocument } from "../../lib/plugins/openapi.js";

export const fixture = getPath().resolve(import.meta.dirname, "fixtures/openapi");

export type Paths = Record<
  string,
  Record<
    string,
    { responses: Record<string, unknown>; requestBody?: unknown; parameters?: unknown }
  >
>;

export function routeSet(): RouteSet {
  const set = new RouteSet();
  set.draw(function (this: Mapper) {
    this.resources("posts", { only: ["index", "show", "create", "update", "destroy"] });
    this.get("posts/feed(/:locale)", { to: "posts#feed" });
    this.get("posts/titles", { to: "posts#titles" });
    this.get("posts/ids", { to: "posts#ids" });
    this.get("posts/dated", { to: "posts#dated" });
    this.get("posts/envelope", { to: "posts#envelope" });
    this.get("posts/comments", { to: "posts#comments" });
    this.get("articles/generic", { to: "articles#generic" });
    this.get("articles/plain", { to: "articles#plain" });
    this.get("articles/recursive", { to: "articles#recursive" });
    this.get("articles/mutual", { to: "articles#mutual" });
    this.get("articles/chained", { to: "articles#chained" });
    this.get("articles/helper", { to: "articles#helper" });
    this.get("articles/anonymous", { to: "articles#anonymous" });
    this.resources("articles", { only: ["index", "show", "update"] });
    for (const action of [
      "receive",
      "raw",
      "control",
      "merge",
      "refused",
      "local",
      "bound",
      "deep",
      "listed",
      "filters",
      "account",
      "profile",
      "keyless",
      "nested",
      "untyped",
      "signup",
      "subscribe",
      "upload",
    ]) {
      this.post(`hooks/${action}`, { to: `hooks#${action}` });
    }
    for (const action of [
      "kept",
      "text",
      "mixed",
      "link",
      "links",
      "metadata",
      "unfurled",
      "opengraph",
      "times",
      "nullable",
      "missing",
      "flag",
      "optional",
      "preview",
      "nested",
      "indexed",
      "opaque",
    ]) {
      this.get(`renders/${action}`, { to: `renders#${action}` });
    }
    for (const action of [
      "errors",
      "failure",
      "links",
      "metas",
      "written",
      "dictionary",
      "pair",
      "rest",
      "tree",
      "forest",
      "branch",
      "ring",
      "branded",
      "holder",
      "row",
      "foreign",
      "timed",
      "plain",
      "cycle",
      "both",
      "boxed",
      "scoped",
      "mapped",
      "sets",
      "deep",
    ]) {
      this.get(`shapes/${action}`, { to: `shapes#${action}` });
    }
    this.get("hooks/search", { to: "hooks#search" });
    this.resources("hooks", { only: ["create", "destroy"] });
    this.namespace("admin", function (this: Mapper) {
      this.resources("posts", { only: ["index"] });
    });
  });
  return set;
}

let memo: ReturnType<typeof openapiDocument> | undefined;

export function generate(): ReturnType<typeof openapiDocument> {
  return (memo ??= build());
}

export function build(): ReturnType<typeof openapiDocument> {
  const routes = new RoutesInspector(routeSet().routes()).format(new OpenapiFormatter());
  const configPath = getPath().join(fixture, "tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, fixture);
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  return openapiDocument(program, routes, undefined, [], undefined, fixture);
}
