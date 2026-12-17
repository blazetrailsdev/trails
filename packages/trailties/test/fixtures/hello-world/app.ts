import { RouteSet } from "@blazetrails/actionpack";
import { Application } from "../../../lib/application.js";

export class HelloWorldApp extends Application {}

export function buildRoutes(): RouteSet {
  const routes = new RouteSet();
  const hello = (_env: Record<string, unknown>) =>
    [200, { "content-type": "text/plain" }, ["hello world"]] as const;
  routes.draw(function () {
    this.mount(hello, undefined, { at: "/hello" });
  });
  return routes;
}
