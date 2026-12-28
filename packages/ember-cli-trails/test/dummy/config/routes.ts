import { withOptions } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  withOptions(this, { controller: "high_voltage/pages", action: "show" }, (app) => {
    app.mountEmberApp("my-app", { to: "/no-block", id: "include-index", as: "include_index" });

    app.mountEmberApp("my-app", {
      to: "/empty-block",
      id: "include-index-empty-block",
      as: "include_index_empty_block",
    });

    app.mountEmberApp("my-app", {
      to: "/head-and-body-block",
      id: "include-index-head-and-body",
      as: "include_index_head_and_body",
    });

    app.mountEmberApp("my-app", { to: "/asset-helpers", id: "embedded", as: "embedded" });
  });

  this.mountEmberApp("my-app-dev-server", { to: "/dev-server", as: "dev_server_app" });

  this.get("/outside-the-mount", { to: "high_voltage/pages#show", id: "include-index" });

  this.mountEmberApp("my-app", { to: "/", as: "default" });
});
