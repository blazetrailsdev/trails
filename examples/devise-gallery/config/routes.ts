import { Trails } from "@blazetrails/trailties";

Trails.application.routes().draw(function () {
  this.root("plugins#index");

  this.deviseFor("users");
  this.get("classic-account", { to: "classic_account#show", as: "user_root" });

  this.get("letter-opener", { to: "letter_opener#show", as: "letter_opener" });

  if (!Trails.env.isProduction()) {
    this.namespace("demo", function () {
      this.resource("message", { only: ["create"] });
      this.resource("idle_session", { path: "idle-session", only: ["create"] });
      this.resource("expired_lock", { path: "expired-lock", only: ["create"] });
    });
  }

  this.get("up", { to: "trails/health#show", as: "trails_health_check" });
});
