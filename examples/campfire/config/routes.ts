import { Trails } from "@blazetrails/trailties";
import { Current } from "../app/models/current.ts";

Trails.application.routes().draw(function () {
  this.root("welcome#show");

  this.resource("first_run");

  this.resource("session", function () {
    this.scope({ module: "sessions" }, function () {
      this.resources("transfers", { only: ["show", "update"] });
    });
  });

  this.resource("account", function () {
    this.scope({ module: "accounts" }, function () {
      this.resources("users");

      this.resources("bots", function () {
        this.scope({ module: "bots" }, function () {
          this.resource("key", { only: "update" });
        });
      });

      this.resource("join_code", { only: "create" });
      this.resource("logo", { only: ["show", "destroy"] });
      this.resource("custom_styles", { only: ["edit", "update"] });
    });
  });

  this.direct("fresh_account_logo", function (options: Record<string, unknown>) {
    return this.routeFor("account_logo", {
      v: Current.account?.updatedAt?.toFs("number"),
      size: options["size"],
    });
  });

  this.get("join/:join_code", { to: "users#new", as: "join" });
  this.post("join/:join_code", { to: "users#create" });

  this.resources("qr_code", { only: "show" });

  this.resources("users", { only: "show" }, function () {
    this.scope({ module: "users" }, function () {
      this.resource("avatar", { only: ["show", "destroy"] });
      this.resource("ban", { only: ["create", "destroy"] });

      this.scope({ defaults: { user_id: "me" } }, function () {
        this.resource("sidebar", { only: "show" });
        this.resource("profile");
        this.resources("push_subscriptions", function () {
          this.scope({ module: "push_subscriptions" }, function () {
            this.resources("test_notifications", { only: "create" });
          });
        });
      });
    });
  });

  this.namespace("autocompletable", function () {
    this.resources("users", { only: "index" });
  });

  this.direct(
    "fresh_user_avatar",
    function (user: { avatarToken: string; updatedAt: { toFs(f: string): string } }) {
      return this.routeFor("user_avatar", user.avatarToken, { v: user.updatedAt.toFs("number") });
    },
  );

  this.resources("rooms", function () {
    this.resources("messages");

    this.nested(function () {
      this.scope({ path: ":bot_key", as: "bot", defaults: { format: "json" } }, function () {
        this.resources(
          "messages",
          { controller: "messages/by_bots", only: ["index", "create", "update", "destroy"] },
          function () {
            this.resources("boosts", {
              controller: "messages/boosts/by_bots",
              only: ["create", "destroy"],
            });
          },
        );
      });
    });

    this.scope({ module: "rooms" }, function () {
      this.resource("refresh", { only: "show" });
      this.resource("settings", { only: "show" });
      this.resource("involvement", { only: ["show", "update"] });
    });

    this.get("@:message_id", { to: "rooms#show", as: "at_message" });
  });

  this.namespace("rooms", function () {
    this.resources("opens");
    this.resources("closeds");
    this.resources("directs");
  });

  this.resources("messages", function () {
    this.scope({ module: "messages" }, function () {
      this.resources("boosts");
    });
  });

  this.resources("searches", { only: ["index", "create"] }, function () {
    this.delete("clear", { on: "collection" });
  });

  this.resource("unfurl_link", { only: "create" });

  this.get("webmanifest", { to: "pwa#manifest" });
  this.get("service-worker", { to: "pwa#service_worker" });

  this.get("up", { to: "trails/health#show", as: "trails_health_check" });
});
