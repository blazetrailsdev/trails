import "./constants.info-controller.generated.js";
import { isBlank, presence } from "@blazetrails/activesupport";
import { ActionDispatch, RoutesInspector, RouteWrapper } from "@blazetrails/actionpack";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { RFC2396_PARSER } from "@blazetrails/ruby-compat/uri/common";
import { ApplicationController } from "./application-controller.js";
import { Trails } from "./trails.js";
import { Info } from "./info.js";
import { Annotation, SourceAnnotationExtractor } from "./source-annotation-extractor.js";

export interface RouteSearchResult {
  exact: string[];
  fuzzy: string[];
}

export class InfoController extends ApplicationController {
  info?: string;
  pageTitle?: string;
  routesInspector?: RoutesInspector;
  annotations?: Map<string, Annotation[]>;
  /** @noRailsEquivalent PERMANENT */
  openapi?: { paths?: Record<string, Record<string, unknown>> } | null;

  static override controllerPath(): string {
    return "trails/info";
  }

  static {
    this.layout(function (this: InfoController) {
      return this.request.isXhr() ? false : "application";
    });
  }

  async index(): Promise<void> {
    await this.redirectTo({ action: "routes" });
  }

  properties(): void {
    this.info = Info.toHtml();
    this.pageTitle = "Properties";
  }

  async routes(): Promise<void> {
    let query = this.params.get("query") as string | undefined;
    if (query != null) {
      query = RFC2396_PARSER.escape(query);
      await this.render({
        json: {
          exact: this.matchingRoutes({ query, exactMatch: true }),
          fuzzy: this.matchingRoutes({ query, exactMatch: false }),
        },
      });
    } else {
      this.routesInspector = new RoutesInspector(Trails.application!.routes().routes());
      this.pageTitle = "Routes";
    }
  }

  notes(): void {
    const tags = (presence(this.params.get("tag")) as string | null) ?? Annotation.tags.join("|");
    this.annotations = new SourceAnnotationExtractor(tags).find(Annotation.directories);
  }

  /** @noRailsEquivalent PERMANENT */
  async api(): Promise<void> {
    const path = Trails.root()!.join("tmp", "openapi.json").toString();
    const document = (await File.isExistAsync(path)) ? await File.readAsync(path) : null;
    await this.respondTo((format) => {
      format.html(() => {
        this.openapi = document == null ? null : JSON.parse(document);
        this.pageTitle = "API";
      });
      format.json(async () => {
        if (document == null) {
          await this.head(":not_found");
        } else {
          await this.render({ plain: document, contentType: "application/json" });
        }
      });
    });
  }

  private matchingRoutes({ query, exactMatch }: { query: string; exactMatch: boolean }): string[] {
    if (isBlank(query)) return [];
    const normalizedPath = ("/" + query).replace(/\/+/g, "/");
    const queryWithoutUrlOrPathSuffix = query
      .replace(/(\w)(_path$)/, "$1")
      .replace(/(\w)(_url$)/, "$1");
    return [...Trails.application!.routes().routes()].flatMap((route) => {
      const routeWrapper = new RouteWrapper(route);
      let match: unknown;
      if (exactMatch) {
        match = route.path.match(normalizedPath);
        match ||= queryWithoutUrlOrPathSuffix === routeWrapper.name;
      } else {
        match = routeWrapper.path.match(new RegExp(query));
        match ||= routeWrapper.name.includes(queryWithoutUrlOrPathSuffix);
      }
      match ||= query === routeWrapper.verb;
      if (!match) {
        const controllerAction = RFC2396_PARSER.escape(routeWrapper.reqs);
        match = exactMatch ? query === controllerAction : controllerAction.includes(query);
      }
      return match ? [routeWrapper.path] : [];
    });
  }
}

/** @inventedArm rbFRequire — PERMANENT */
await rbFRequire(ActionDispatch.loadPath, "action_dispatch/middleware/debug_view");
InfoController.prependViewPath(ActionDispatch.DebugView.RESCUES_TEMPLATE_PATHS);
InfoController.beforeAction(":requireLocalBang");

Trails.InfoController = InfoController;

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "layouts/application": Pick<InfoController, "pageTitle">;
    "trails/info/properties": Required<Pick<InfoController, "info" | "pageTitle">>;
    "trails/info/routes": Required<Pick<InfoController, "routesInspector" | "pageTitle">>;
    "trails/info/notes": Required<Pick<InfoController, "annotations">>;
    "trails/info/api": Required<Pick<InfoController, "openapi" | "pageTitle">>;
  }
}
