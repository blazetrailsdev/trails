import type { Mapper, RouteSet } from "@blazetrails/actionpack";
import { Engine } from "../../../lib/lexxy/engine.js";
import { LexxyApp } from "../lib/lexxy-app.js";
import { TopLevel } from "@blazetrails/activesupport";

(TopLevel.Trails!.application!.routes() as unknown as RouteSet).draw(function (this: Mapper) {
  this.root("sandbox#show");

  this.resources("posts", "people", "groups");
  this.resources("trix_posts");

  this.get("sandbox", { to: "sandbox#show" });
  this.get("sandbox/:template", { to: "sandbox#show" });
  this.resources("demo_contents", { only: "show" });

  this.resources("authenticated_direct_uploads", {
    only: ["create", "update"],
    subdomain: LexxyApp.authenticatedStorageSubdomain(),
  });

  this.mount(Engine as unknown as Parameters<Mapper["mount"]>[0], { at: "/lexxy" });
});
