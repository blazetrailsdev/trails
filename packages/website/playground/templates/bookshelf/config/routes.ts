import { Trails } from "@blazetrails/trailties";

Trails.application.routes().draw(function () {
  this.root("books#index");
  this.resources("books", { only: ["index", "show"] }, function () {
    this.resources("reviews", { only: ["create", "destroy"] });
    this.resources("shelvings", { only: ["create", "destroy"] });
  });
  this.resources("authors", { only: ["index", "show"] });
  this.resources("genres", { only: ["index", "show"] });
  this.resources("tags", { only: ["show"] });
  this.resources("readers", { only: ["index", "show", "new", "create"] });
  this.resource("session", { only: ["create", "destroy"] });
});
