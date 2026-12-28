import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.mountEmberAssets("my-app", { to: "/" });
  this.get("/nested", { to: "application#index", as: "nested" });

  this.get("/relative", { to: "application#relative", as: "relative" });

  this.root({ to: "application#index" });
});
