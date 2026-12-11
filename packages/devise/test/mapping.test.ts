import { describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import "./test-helper.js";
import { Devise } from "../lib/index.js";
import { Mapping } from "../lib/mapping.js";
import { Admin } from "./trails-app/app/active-record/admin.js";
import { User } from "./trails-app/app/active-record/user.js";

describe("MappingTest", () => {
  it("store options", () => {
    const mapping = Devise.mappings["user"];
    expect(mapping.to).toEqual(User);
    expect(mapping.modules).toEqual(
      (User as typeof User & { deviseModules: string[] }).deviseModules,
    );
    expect(mapping.scopedPath).toEqual("users");
    expect(mapping.singular).toEqual("user");
    expect(mapping.path).toEqual("users");
    expect(mapping.fullpath).toEqual("/users");
  });

  it("store options with namespace", () => {
    const mapping = Devise.mappings["publisher_account"];
    expect(mapping.to).toEqual(Admin);
    expect(mapping.scopedPath).toEqual("publisher/accounts");
    expect(mapping.singular).toEqual("publisher_account");
    expect(mapping.path).toEqual("accounts");
    expect(mapping.fullpath).toEqual("/publisher/accounts");
  });

  it("allows path to be given", () => {
    expect(Devise.mappings["admin"].path).toEqual("admin_area");
  });

  it("allows to skip all routes", () => {
    expect(Devise.mappings["skip_admin"].usedRoutes).toEqual([]);
  });

  it("sign_out_via defaults to :delete", () => {
    expect(Devise.mappings["user"].signOutVia).toEqual("delete");
  });

  it("allows custom sign_out_via to be given", () => {
    expect(Devise.mappings["sign_out_via_delete"].signOutVia).toEqual("delete");
    expect(Devise.mappings["sign_out_via_post"].signOutVia).toEqual("post");
    expect(Devise.mappings["sign_out_via_delete_or_post"].signOutVia).toEqual(["delete", "post"]);
  });

  it("allows custom singular to be given", () => {
    expect(Devise.mappings["manager"].path).toEqual("accounts");
  });

  it("has strategies depending on the model declaration", () => {
    expect(Devise.mappings["user"].strategies).toEqual(["rememberable", "databaseAuthenticatable"]);
    expect(Devise.mappings["admin"].strategies).toEqual(["databaseAuthenticatable"]);
  });

  it("has no input strategies depending on the model declaration", () => {
    expect(Devise.mappings["user"].noInputStrategies).toEqual(["rememberable"]);
    expect(Devise.mappings["admin"].noInputStrategies).toEqual([]);
  });

  it("find scope for a given object", () => {
    expect(Mapping.findScopeBang(User)).toEqual("user");
    expect(Mapping.findScopeBang("user")).toEqual("user");
    expect(Mapping.findScopeBang("user")).toEqual("user");
    expect(Mapping.findScopeBang(new User())).toEqual("user");
  });

  it("find scope works with single table inheritance", () => {
    expect(Mapping.findScopeBang(class extends User {})).toEqual("user");
    expect(Mapping.findScopeBang(new (class extends User {})())).toEqual("user");
  });

  it("find scope uses devise_scope", () => {
    const user = new User();
    Object.defineProperty(user, "deviseScope", { value: "special_scope" });
    expect(Mapping.findScopeBang(user)).toEqual("special_scope");
  });

  it("find scope raises an error if cannot be found", () => {
    expect(() => Mapping.findScopeBang(String)).toThrow(RuntimeError);
  });

  it("return default path names", () => {
    const mapping = Devise.mappings["user"];
    expect(mapping.pathNames.get("signIn")).toEqual("sign-in");
    expect(mapping.pathNames.get("signOut")).toEqual("sign-out");
    expect(mapping.pathNames.get("password")).toEqual("password");
    expect(mapping.pathNames.get("confirmation")).toEqual("confirmation");
    expect(mapping.pathNames.get("signUp")).toEqual("sign-up");
    expect(mapping.pathNames.get("unlock")).toEqual("unlock");
  });

  it("allow custom path names to be given", () => {
    const mapping = Devise.mappings["manager"];
    expect(mapping.pathNames.get("signIn")).toEqual("login");
    expect(mapping.pathNames.get("signOut")).toEqual("logout");
    expect(mapping.pathNames.get("password")).toEqual("secret");
    expect(mapping.pathNames.get("confirmation")).toEqual("verification");
    expect(mapping.pathNames.get("signUp")).toEqual("register");
    expect(mapping.pathNames.get("unlock")).toEqual("unblock");
  });

  it("magic predicates", () => {
    let mapping = Devise.mappings["user"] as Mapping & Record<string, () => boolean>;
    expect(mapping.isAuthenticatable()).toBeTruthy();
    expect(mapping.isConfirmable()).toBeTruthy();
    expect(mapping.isRecoverable()).toBeTruthy();
    expect(mapping.isRememberable()).toBeTruthy();
    expect(mapping.isRegisterable()).toBeTruthy();

    mapping = Devise.mappings["admin"] as Mapping & Record<string, () => boolean>;
    expect(mapping.isAuthenticatable()).toBeTruthy();
    expect(mapping.isRecoverable()).toBeTruthy();
    expect(mapping.isLockable()).toBeTruthy();
    expect(mapping.isOmniauthable()).toBeFalsy();
  });

  it("find mapping by path", () => {
    expect(() => Mapping.findByPathBang("/accounts/facebook/callback")).toThrow(RuntimeError);

    expect(() => Mapping.findByPathBang("/:locale/accounts/login")).not.toThrow();

    expect(() => Mapping.findByPathBang("/accounts/facebook/callback", "path")).not.toThrow();
  });
});
