import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.deviseFor("accounts");

  this.root({ to: "home#index" });
});
