// This file is auto-generated from the current state of the database. Instead
// of editing this file, please use the migrations feature of Active Record to
// incrementally modify your database, and then regenerate this schema definition.
//
// This file is the source Trails uses to define your schema when running `bin/trails
// db:schema:load`. When creating a new database, `bin/trails db:schema:load` tends to
// be faster and is potentially less error prone than running all of your
// migrations from scratch. Old migrations may fail to apply correctly if those
// migrations use external dependencies or application code.
//
// It's strongly recommended that you check this file into your version control system.

import { Schema } from "@blazetrails/activerecord";
import type { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";

await Schema.get(8.1).define<SQLite3Adapter>({ version: 2027_01_01_000005 }, async (ctx) => {
  await ctx.createTable("admins", { force: "cascade" }, (t) => {
    t.string("email", { default: "", null: false });
    t.string("encrypted_password", { default: "", null: false });
    t.string("reset_password_token");
    t.datetime("reset_password_sent_at");
    t.integer("failed_attempts", { default: 0, null: false });
    t.string("unlock_token");
    t.datetime("locked_at");
    t.datetime("password_changed_at");
    t.string("unique_session_id");
    t.datetime("last_activity_at");
    t.datetime("expired_at");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.integer("security_question_id");
    t.string("security_question_answer");
    t.string("paranoid_verification_code");
    t.integer("paranoid_verification_attempt", { default: 0 });
    t.datetime("paranoid_verified_at");
    t.index(["email"], { name: "index_admins_on_email", unique: true });
    t.index(["expired_at"], { name: "index_admins_on_expired_at" });
    t.index(["last_activity_at"], { name: "index_admins_on_last_activity_at" });
    t.index(["paranoid_verification_code"], { name: "index_admins_on_paranoid_verification_code" });
    t.index(["paranoid_verified_at"], { name: "index_admins_on_paranoid_verified_at" });
    t.index(["password_changed_at"], { name: "index_admins_on_password_changed_at" });
    t.index(["reset_password_token"], {
      name: "index_admins_on_reset_password_token",
      unique: true,
    });
    t.index(["unlock_token"], { name: "index_admins_on_unlock_token", unique: true });
  });

  await ctx.createTable("devise_invitations", { force: "cascade" }, (t) => {
    t.string("invitation_token");
    t.datetime("invitation_created_at");
    t.datetime("invitation_sent_at");
    t.datetime("invitation_accepted_at");
    t.datetime("superseded_at");
    t.string("superseded_reason");
    t.datetime("revoked_at");
    t.datetime("resource_created_at");
    t.json("invite_key", { default: {}, null: false });
    t.string("invite_key_digest", { null: false });
    t.string("invitable_type");
    t.integer("invitable_id");
    t.string("invited_by_type");
    t.integer("invited_by_id");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["invitable_type", "invitable_id"], { name: "index_devise_invitations_on_invitable" });
    t.index(["invitable_type", "invite_key_digest"], {
      name: "index_devise_invitations_on_type_and_invite_key",
    });
    t.index(["invitation_token"], {
      name: "index_devise_invitations_on_invitation_token",
      unique: true,
    });
    t.index(["invited_by_type", "invited_by_id"], {
      name: "index_devise_invitations_on_invited_by",
    });
  });

  await ctx.createTable("everythings", { force: "cascade" }, (t) => {
    t.string("email", { default: "", null: false });
    t.string("encrypted_password", { default: "", null: false });
    t.string("otp_secret");
    t.integer("consumed_timestep");
    t.boolean("otp_required_for_login", { default: false, null: false });
    t.text("otp_backup_codes");
    t.string("webauthn_id");
    t.integer("invitation_limit");
    t.datetime("remember_created_at");
    t.string("reset_password_token");
    t.datetime("reset_password_sent_at");
    t.string("confirmation_token");
    t.datetime("confirmed_at");
    t.datetime("confirmation_sent_at");
    t.string("unconfirmed_email");
    t.integer("failed_attempts", { default: 0, null: false });
    t.string("unlock_token");
    t.datetime("locked_at");
    t.integer("sign_in_count", { default: 0, null: false });
    t.datetime("current_sign_in_at");
    t.datetime("last_sign_in_at");
    t.string("current_sign_in_ip");
    t.string("last_sign_in_ip");
    t.datetime("password_changed_at");
    t.string("unique_session_id");
    t.datetime("last_activity_at");
    t.datetime("expired_at");
    t.integer("security_question_id");
    t.string("security_question_answer");
    t.string("paranoid_verification_code");
    t.integer("paranoid_verification_attempt", { default: 0 });
    t.datetime("paranoid_verified_at");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.boolean("has_generated_password", { default: false, null: false });
    t.index(["confirmation_token"], {
      name: "index_everythings_on_confirmation_token",
      unique: true,
    });
    t.index(["email"], { name: "index_everythings_on_email", unique: true });
    t.index(["reset_password_token"], {
      name: "index_everythings_on_reset_password_token",
      unique: true,
    });
    t.index(["unlock_token"], { name: "index_everythings_on_unlock_token", unique: true });
    t.index(["webauthn_id"], { name: "index_everythings_on_webauthn_id", unique: true });
  });

  await ctx.createTable("identities", { force: "cascade" }, (t) => {
    t.integer("everything_id", { null: false });
    t.string("provider", { null: false });
    t.string("uid", { null: false });
    t.string("email");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["everything_id"], { name: "index_identities_on_everything_id" });
    t.index(["provider", "uid"], { name: "index_identities_on_provider_and_uid", unique: true });
  });

  await ctx.createTable("members", { force: "cascade" }, (t) => {
    t.string("email", { default: "", null: false });
    t.datetime("remember_created_at");
    t.string("remember_token", { limit: 20 });
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["email"], { name: "index_members_on_email", unique: true });
  });

  await ctx.createTable("old_passwords", { force: "cascade" }, (t) => {
    t.string("encrypted_password", { null: false });
    t.string("password_archivable_type", { null: false });
    t.integer("password_archivable_id", { null: false });
    t.datetime("created_at");
    t.index(["password_archivable_type", "password_archivable_id"], {
      name: "index_password_archivable",
    });
  });

  await ctx.createTable("passkey_users", { force: "cascade" }, (t) => {
    t.string("email", { default: "", null: false });
    t.string("encrypted_password", { default: "", null: false });
    t.string("webauthn_id");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.string("reset_password_token");
    t.datetime("reset_password_sent_at");
    t.index(["email"], { name: "index_passkey_users_on_email", unique: true });
    t.index(["reset_password_token"], {
      name: "index_passkey_users_on_reset_password_token",
      unique: true,
    });
    t.index(["webauthn_id"], { name: "index_passkey_users_on_webauthn_id", unique: true });
  });

  await ctx.createTable("security_questions", { force: "cascade" }, (t) => {
    t.string("locale", { null: false });
    t.string("name", { null: false });
  });

  await ctx.createTable("teammates", { force: "cascade" }, (t) => {
    t.string("email", { default: "", null: false });
    t.string("encrypted_password", { default: "", null: false });
    t.string("reset_password_token");
    t.datetime("reset_password_sent_at");
    t.datetime("remember_created_at");
    t.integer("invitation_limit");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["email"], { name: "index_teammates_on_email", unique: true });
    t.index(["reset_password_token"], {
      name: "index_teammates_on_reset_password_token",
      unique: true,
    });
  });

  await ctx.createTable("two_factor_users", { force: "cascade" }, (t) => {
    t.string("email", { default: "", null: false });
    t.string("encrypted_password", { default: "", null: false });
    t.string("otp_secret");
    t.integer("consumed_timestep");
    t.boolean("otp_required_for_login", { default: false, null: false });
    t.text("otp_backup_codes");
    t.string("reset_password_token");
    t.datetime("reset_password_sent_at");
    t.integer("failed_attempts", { default: 0, null: false });
    t.string("unlock_token");
    t.datetime("locked_at");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["email"], { name: "index_two_factor_users_on_email", unique: true });
    t.index(["reset_password_token"], {
      name: "index_two_factor_users_on_reset_password_token",
      unique: true,
    });
    t.index(["unlock_token"], { name: "index_two_factor_users_on_unlock_token", unique: true });
  });

  await ctx.createTable("users", { force: "cascade" }, (t) => {
    t.string("email", { default: "", null: false });
    t.string("encrypted_password", { default: "", null: false });
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.string("reset_password_token");
    t.datetime("reset_password_sent_at");
    t.datetime("remember_created_at");
    t.integer("sign_in_count", { default: 0, null: false });
    t.datetime("current_sign_in_at");
    t.datetime("last_sign_in_at");
    t.string("current_sign_in_ip");
    t.string("last_sign_in_ip");
    t.string("confirmation_token");
    t.datetime("confirmed_at");
    t.datetime("confirmation_sent_at");
    t.string("unconfirmed_email");
    t.integer("failed_attempts", { default: 0, null: false });
    t.string("unlock_token");
    t.datetime("locked_at");
    t.string("provider");
    t.string("uid");
    t.index(["confirmation_token"], { name: "index_users_on_confirmation_token", unique: true });
    t.index(["email"], { name: "index_users_on_email", unique: true });
    t.index(["provider", "uid"], { name: "index_users_on_provider_and_uid", unique: true });
    t.index(["reset_password_token"], {
      name: "index_users_on_reset_password_token",
      unique: true,
    });
    t.index(["unlock_token"], { name: "index_users_on_unlock_token", unique: true });
  });

  await ctx.createTable("webauthn_credentials", { force: "cascade" }, (t) => {
    t.string("external_id", { null: false });
    t.string("name", { null: false });
    t.text("public_key", { null: false });
    t.integer("sign_count", { limit: 8, null: false });
    t.integer("passkey_user_id");
    t.integer("authentication_factor", { limit: 1, null: false });
    t.boolean("discoverable", { default: false, null: false });
    t.boolean("uv_initialized", { default: false, null: false });
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.integer("everything_id");
    t.index(["everything_id"], { name: "index_webauthn_credentials_on_everything_id" });
    t.index(["external_id"], { name: "index_webauthn_credentials_on_external_id", unique: true });
    t.index(["passkey_user_id"], { name: "index_webauthn_credentials_on_passkey_user_id" });
  });

  await ctx.addForeignKey("identities", "everythings");
  await ctx.addForeignKey("webauthn_credentials", "everythings");
  await ctx.addForeignKey("webauthn_credentials", "passkey_users");
});
