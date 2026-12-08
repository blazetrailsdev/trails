import { withOptions } from "@blazetrails/activesupport";
import { Devise } from "./devise.js";

withOptions(Devise, { model: true }, (d) => {
  withOptions(d, { strategy: true }, (s) => {
    const routes = [null, "new", "destroy"];
    s.addModule("databaseAuthenticatable", { controller: "sessions", route: { session: routes } });
    s.addModule("rememberable", { noInput: true });
  });

  d.addModule("omniauthable", { controller: "omniauthCallbacks", route: "omniauthCallback" });

  let routes = [null, "new", "edit"];
  d.addModule("recoverable", { controller: "passwords", route: { password: routes } });
  d.addModule("registerable", {
    controller: "registrations",
    route: { registration: (routes.push("cancel"), routes) },
  });
  d.addModule("validatable");

  routes = [null, "new"];
  d.addModule("confirmable", { controller: "confirmations", route: { confirmation: routes } });
  d.addModule("lockable", { controller: "unlocks", route: { unlock: routes } });
  d.addModule("timeoutable");

  d.addModule("trackable");
});
