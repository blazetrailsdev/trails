import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.resources("articles", { only: ["create"] });
  this.resources("widgets", { only: ["create", "update", "destroy"] });
});
