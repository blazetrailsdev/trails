import { Trails } from "@blazetrails/trailties";

const ok = (body: string) => () => [200, {}, [body]];

Trails.application!.routes().draw(function () {
  this.deviseFor("password_users");
  this.deviseFor("passwordless_confirmable_users", {
    controllers: { sessions: "devise/passwordless/sessions" },
  });

  this.deviseFor("passwordless_users", {
    controllers: { sessions: "devise/passwordless/sessions" },
  });

  this.namespace("test_custom_controllers", undefined, {}, () => {
    this.deviseFor("passwordless_users", {
      controllers: {
        sessions: "custom_sessions",
        magicLinks: "custom_magic_links",
      },
    });
    this.get("foo", { to: ok("foo") });
    this.get("bar", { to: ok("bar") });
  });

  this.namespace("test_custom_after_magic_link_sent_redirect", undefined, {}, () => {
    this.deviseFor("passwordless_users", {
      controllers: {
        sessions: "after_magic_link_sent_sessions",
      },
    });
    this.get("baz", { to: ok("baz") });
  });
  this.get("custom_after_magic_link_sent", { to: ok("custom_after_magic_link_sent") });

  this.deviseFor("combined_users");
  this.namespace("passwordless", undefined, {}, () => {
    this.deviseFor("combined_users", {
      controllers: { sessions: "devise/passwordless/sessions" },
    });
  });

  this.root({ to: "welcome#index" });
});
