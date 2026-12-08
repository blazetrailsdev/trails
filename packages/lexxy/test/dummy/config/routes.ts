import type { Mapper, RouteSet } from "@blazetrails/actionpack";
import { LexxyApp } from "../lib/lexxy-app.js";
import { TopLevel } from "@blazetrails/activesupport";

(TopLevel.Trails!.application!.routes() as unknown as RouteSet).draw(function (this: Mapper) {
  this.resources("posts", "people", "groups");
  this.resources("trix_posts");

  this.resources("authenticated_direct_uploads", {
    only: ["create", "update"],
    subdomain: LexxyApp.authenticatedStorageSubdomain(),
  });
});
