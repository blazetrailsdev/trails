import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.deviseFor("users");
  this.deviseFor("admins");
  this.deviseFor("bypass_users");
  this.get("user", { to: "home#user" });
  this.get("admin", { to: "home#admin" });
  this.get("bypass_user", { to: "home#bypassUser" });
  this.root({ to: "home#index" });
});
