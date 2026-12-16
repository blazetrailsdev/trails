import { Schema } from "@blazetrails/activerecord";
import type { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";

await Schema.get(8.1).define<SQLite3Adapter>({ version: 2026_12_16_163134 }, async (ctx) => {
  await ctx.createTable("follows", { force: "cascade" }, (t) => {
    t.integer("follower_id");
    t.integer("followee_id");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["follower_id", "followee_id"], {
      name: "index_follows_on_follower_id_and_followee_id",
      unique: true,
    });
  });

  await ctx.createTable("likes", { force: "cascade" }, (t) => {
    t.integer("user_id");
    t.integer("tweet_id");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["user_id", "tweet_id"], { name: "index_likes_on_user_id_and_tweet_id", unique: true });
  });

  await ctx.createTable("tweets", { force: "cascade" }, (t) => {
    t.integer("user_id");
    t.text("body");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
  });

  await ctx.createTable("users", { force: "cascade" }, (t) => {
    t.string("handle");
    t.string("display_name");
    t.string("bio");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.string("email", { default: "", null: false });
    t.string("encrypted_password", { default: "", null: false });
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
    t.index(["confirmation_token"], { name: "index_users_on_confirmation_token", unique: true });
    t.index(["email"], { name: "index_users_on_email", unique: true });
    t.index(["handle"], { name: "index_users_on_handle", unique: true });
    t.index(["reset_password_token"], {
      name: "index_users_on_reset_password_token",
      unique: true,
    });
    t.index(["unlock_token"], { name: "index_users_on_unlock_token", unique: true });
  });
});
