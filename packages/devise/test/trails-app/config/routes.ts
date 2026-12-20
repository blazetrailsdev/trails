import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.resources("users", { only: ["index"] }, () => {
    this.member(() => {
      this.get(":expire");
      this.get(":accept");
      this.get(":editForm");
      this.put(":updateForm");
    });

    this.authenticate(() => {
      this.post(":exhibit", { on: "member" });
    });
  });

  this.resources("admins", { only: ["index"] });

  this.resources("streaming", { only: ["index"] });

  // BLOCKED: devise-test-app-initializer-omniauth-providers
  this.deviseFor("users", {
    controllers: { omniauthCallbacks: "users/omniauth_callbacks" },
    skip: "omniauthCallbacks",
  });

  this.deviseFor("user_on_main_apps", {
    className: "UserOnMainApp",
    routerName: "mainApp",
    module: "devise",
  });

  this.deviseFor("user_on_engines", {
    className: "UserOnEngine",
    routerName: "fakeEngine",
    module: "devise",
  });

  this.deviseFor("user_without_email", {
    className: "UserWithoutEmail",
    routerName: "mainApp",
    module: "devise",
  });

  this.as("user", () => {
    this.get("/as/sign_in", { to: "devise/sessions#new" });
  });

  this.get("/sign_in", { to: "devise/sessions#new" });

  this.deviseFor("user", {
    only: ["registrations"],
    controllers: { registrations: "custom/registrations" },
    as: "custom",
    path: "custom",
  });

  this.deviseFor("admin", {
    path: "admin_area",
    controllers: { sessions: "admins/sessions" },
    skip: "passwords",
  });

  this.get("/admin_area/home", { to: "admins#index", as: "admin_root" });
  this.get("/anywhere", { to: "foo#bar", as: "new_admin_password" });

  this.authenticate("admin", () => {
    this.get("/private", { to: "home#private", as: "private" });
  });

  this.authenticate(
    "admin",
    (admin) => (admin as { hasActive: boolean }).hasActive,
    () => {
      this.get("/private/active", { to: "home#private", as: "private_active" });
    },
  );

  this.authenticated("admin", () => {
    this.get("/dashboard", { to: "home#adminDashboard" });
  });

  this.authenticated(
    "admin",
    (admin) => (admin as { hasActive: boolean }).hasActive,
    () => {
      this.get("/dashboard/active", { to: "home#adminDashboard" });
    },
  );

  this.authenticated(() => {
    this.get("/dashboard", { to: "home#userDashboard" });
  });

  this.unauthenticated(() => {
    this.get("/join", { to: "home#join" });
  });

  this.deviseFor("headquarters_admin", {
    className: "Admin",
    path: "headquarters",
    constraints: { host: /192\.168\.1\.\d\d\d/ },
  });

  this.constraints({ host: /192\.168\.1\.\d\d\d/ }, () => {
    this.deviseFor("homebase_admin", { className: "Admin", path: "homebase" });
  });

  this.scope({ subdomain: "sub" }, () => {
    this.deviseFor("subdomain_users", { className: "User", only: ["sessions"] });
  });

  this.deviseFor("skip_admin", { className: "Admin", skip: "all" });

  this.deviseFor("htmlonly_admin", {
    className: "Admin",
    skip: ["confirmations", "unlocks"],
    path: "htmlonly_admin",
    format: false,
    skipHelpers: ["confirmations", "unlocks"],
  });
  this.deviseFor("htmlonly_users", {
    className: "User",
    only: ["confirmations", "unlocks"],
    path: "htmlonly_users",
    format: false,
    skipHelpers: true,
  });

  this.deviseFor("reader", { className: "User", only: "passwords" });

  this.scope({ host: "sub.example.com" }, () => {
    this.deviseFor("sub_admin", { className: "Admin" });
  });

  this.namespace(
    "publisher",
    undefined,
    { pathNames: { signIn: "i_dont_care", signOut: "get_out" } },
    () => {
      this.deviseFor("accounts", { className: "Admin", pathNames: { signIn: "get_in" } });
    },
  );

  this.scope(":locale", { module: "invalid" }, () => {
    this.deviseFor("accounts", {
      singular: "manager",
      className: "Admin",
      pathNames: {
        signIn: "login",
        signOut: "logout",
        password: "secret",
        confirmation: "verification",
        unlock: "unblock",
        signUp: "register",
        registration: "management",
        cancel: "giveup",
        edit: "edit/profile",
      },
      failureApp: (_env: unknown) => [404, { "Content-Type": "text/plain" }, ["Oops, not found"]],
      module: "devise",
    });
  });

  this.namespace("sign_out_via", undefined, { module: "devise" }, () => {
    this.deviseFor("deletes", { signOutVia: "delete", className: "Admin" });
    this.deviseFor("posts", { signOutVia: "post", className: "Admin" });
    this.deviseFor("gets", { signOutVia: "get", className: "Admin" });
    this.deviseFor("delete_or_posts", { signOutVia: ["delete", "post"], className: "Admin" });
  });

  this.get("/set", { to: "home#set" });
  this.get("/unauthenticated", { to: "home#unauthenticated" });
  this.get("/custom_strategy/new");

  this.root({ to: "home#index", via: ["get", "post"] });
});
