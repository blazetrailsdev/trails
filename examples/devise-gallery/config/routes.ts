import { Trails } from "@blazetrails/trailties";

Trails.application.routes().draw(function () {
  this.root("plugins#index");

  this.get("letter-opener", { to: "letter_opener#show", as: "letter_opener" });

  // Actions that exist to show a feature off. Production does not draw them.
  if (!Trails.env.isProduction()) {
    this.namespace("demo", function () {
      this.resource("message", { only: ["create"] });
    });
  }

  // Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  // Can be used by load balancers and uptime monitors to verify that the app is live.
  this.get("up", { to: "trails/health#show", as: "trails_health_check" });
});
