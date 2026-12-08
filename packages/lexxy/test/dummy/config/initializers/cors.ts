import * as Rack from "@blazetrails/rack-cors";
import { block } from "@blazetrails/ruby-compat/hash";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.insertBefore(
  0,
  Rack.Cors,
  block(function (this: Rack.Cors) {
    this.allow(function (this: Rack.Resources) {
      this.origins(/^http:\/\/(([^.]*\.)?lexxy\.)?localhost(:\d+)?$/i);

      this.resource("/authenticated_direct_uploads", {
        methods: "post",
        headers: ":any",
        credentials: true,
      });
      this.resource("/authenticated_direct_uploads/*", {
        methods: ["post", "put"],
        headers: ":any",
        credentials: true,
      });
      this.resource("/trails/active_storage/*", {
        methods: ["post", "put"],
        headers: ":any",
        credentials: true,
      });
    });
  }),
);
