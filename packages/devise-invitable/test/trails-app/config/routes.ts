import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.deviseFor("users");
  this.deviseScope("user", () => {
    this.resource("boolean_inviter_invitation", { only: ["new", "create"] });
    this.resource("free_invitation", { only: ["new", "create"] });
    this.resource("restricted_invitation", { only: ["new", "create"] });
    this.resource("admin", { only: ["new", "create"] });
  });
  this.deviseFor("admins");
  this.root({ to: "home#index" });
});
