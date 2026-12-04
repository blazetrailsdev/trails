import { Trails } from "@blazetrails/trailties";

Trails.application.routes().draw(function () {
  this.root("welcome#index");
});
