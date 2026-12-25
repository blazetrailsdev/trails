import { Trails } from "@blazetrails/trailties";

Trails.application.routes().draw(function () {
  this.root("plugins#index");

  this.get("letter-opener", { to: "letter_opener#show", as: "letter_opener" });

  if (!Trails.env.isProduction()) {
    this.namespace("demo", function () {
      this.resource("message", { only: ["create"] });
    });
  }

  this.get("up", { to: "trails/health#show", as: "trails_health_check" });
});
