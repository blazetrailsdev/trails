import { Schema } from "@blazetrails/activerecord";
import type { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";

await Schema.get(8).define<SQLite3Adapter>({ version: 2026_10_05_022000 }, async (ctx) => {
  await ctx.createTable("accounts", { force: "cascade" }, (t) => {
    t.datetime("created_at", { null: false });
    t.text("custom_styles");
    t.string("join_code", { null: false });
    t.string("name", { null: false });
    t.json("settings");
    t.integer("singleton_guard", { default: 0, null: false });
    t.datetime("updated_at", { null: false });
    t.index(["singleton_guard"], { name: "index_accounts_on_singleton_guard", unique: true });
  });

  await ctx.createTable("action_text_rich_texts", { force: "cascade" }, (t) => {
    t.text("body");
    t.datetime("created_at", { null: false });
    t.string("name", { null: false });
    t.bigint("record_id", { null: false });
    t.string("record_type", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["record_type", "record_id", "name"], {
      name: "index_action_text_rich_texts_uniqueness",
      unique: true,
    });
  });

  await ctx.createTable("active_storage_attachments", { force: "cascade" }, (t) => {
    t.bigint("blob_id", { null: false });
    t.datetime("created_at", { null: false });
    t.string("name", { null: false });
    t.bigint("record_id", { null: false });
    t.string("record_type", { null: false });
    t.index(["blob_id"], { name: "index_active_storage_attachments_on_blob_id" });
    t.index(["record_type", "record_id", "name", "blob_id"], {
      name: "index_active_storage_attachments_uniqueness",
      unique: true,
    });
  });

  await ctx.createTable("active_storage_blobs", { force: "cascade" }, (t) => {
    t.bigint("byte_size", { null: false });
    t.string("checksum");
    t.string("content_type");
    t.datetime("created_at", { null: false });
    t.string("filename", { null: false });
    t.string("key", { null: false });
    t.text("metadata");
    t.string("service_name", { null: false });
    t.index(["key"], { name: "index_active_storage_blobs_on_key", unique: true });
  });

  await ctx.createTable("active_storage_variant_records", { force: "cascade" }, (t) => {
    t.bigint("blob_id", { null: false });
    t.string("variation_digest", { null: false });
    t.index(["blob_id", "variation_digest"], {
      name: "index_active_storage_variant_records_uniqueness",
      unique: true,
    });
  });

  await ctx.createTable("bans", { force: "cascade" }, (t) => {
    t.datetime("created_at", { null: false });
    t.string("ip_address", { null: false });
    t.datetime("updated_at", { null: false });
    t.integer("user_id", { null: false });
    t.index(["ip_address"], { name: "index_bans_on_ip_address" });
    t.index(["user_id"], { name: "index_bans_on_user_id" });
  });

  await ctx.createTable("boosts", { force: "cascade" }, (t) => {
    t.integer("booster_id", { null: false });
    t.string("content", { limit: 16, null: false });
    t.datetime("created_at", { null: false });
    t.integer("message_id", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["booster_id"], { name: "index_boosts_on_booster_id" });
    t.index(["message_id"], { name: "index_boosts_on_message_id" });
  });

  await ctx.createTable("memberships", { force: "cascade" }, (t) => {
    t.datetime("connected_at");
    t.integer("connections", { default: 0, null: false });
    t.datetime("created_at", { null: false });
    t.string("involvement", { default: "mentions" });
    t.integer("room_id", { null: false });
    t.datetime("unread_at");
    t.datetime("updated_at", { null: false });
    t.integer("user_id", { null: false });
    t.index(["room_id", "created_at"], { name: "index_memberships_on_room_id_and_created_at" });
    t.index(["room_id", "user_id"], {
      name: "index_memberships_on_room_id_and_user_id",
      unique: true,
    });
    t.index(["room_id"], { name: "index_memberships_on_room_id" });
    t.index(["user_id"], { name: "index_memberships_on_user_id" });
  });

  await ctx.createTable("messages", { force: "cascade" }, (t) => {
    t.string("client_message_id", { null: false });
    t.datetime("created_at", { null: false });
    t.integer("creator_id", { null: false });
    t.integer("room_id", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["creator_id"], { name: "index_messages_on_creator_id" });
    t.index(["room_id", "created_at"], { name: "index_messages_on_room_id_and_created_at" });
    t.index(["room_id", "updated_at"], { name: "index_messages_on_room_id_and_updated_at" });
    t.index(["room_id"], { name: "index_messages_on_room_id" });
  });

  await ctx.createTable("push_subscriptions", { force: "cascade" }, (t) => {
    t.string("auth_key");
    t.datetime("created_at", { null: false });
    t.string("endpoint");
    t.string("p256dh_key");
    t.datetime("updated_at", { null: false });
    t.string("user_agent");
    t.integer("user_id", { null: false });
    t.index(["endpoint", "p256dh_key", "auth_key"], {
      name: "idx_on_endpoint_p256dh_key_auth_key_7553014576",
    });
    t.index(["user_id"], { name: "index_push_subscriptions_on_user_id" });
  });

  await ctx.createTable("rooms", { force: "cascade" }, (t) => {
    t.datetime("created_at", { null: false });
    t.bigint("creator_id", { null: false });
    t.string("name");
    t.string("type", { null: false });
    t.datetime("updated_at", { null: false });
  });

  await ctx.createTable("searches", { force: "cascade" }, (t) => {
    t.datetime("created_at", { null: false });
    t.string("query", { null: false });
    t.datetime("updated_at", { null: false });
    t.integer("user_id", { null: false });
    t.index(["user_id"], { name: "index_searches_on_user_id" });
  });

  await ctx.createTable("sessions", { force: "cascade" }, (t) => {
    t.datetime("created_at", { null: false });
    t.string("ip_address");
    t.datetime("last_active_at", { null: false });
    t.string("token", { null: false });
    t.datetime("updated_at", { null: false });
    t.string("user_agent");
    t.integer("user_id", { null: false });
    t.index(["token"], { name: "index_sessions_on_token", unique: true });
    t.index(["user_id"], { name: "index_sessions_on_user_id" });
  });

  await ctx.createTable("users", { force: "cascade" }, (t) => {
    t.text("bio");
    t.string("bot_token");
    t.datetime("created_at", { null: false });
    t.string("email_address");
    t.string("name", { null: false });
    t.string("password_digest");
    t.integer("role", { default: 0, null: false });
    t.integer("status", { default: 0, null: false });
    t.datetime("updated_at", { null: false });
    t.index(["bot_token"], { name: "index_users_on_bot_token", unique: true });
    t.index(["email_address"], { name: "index_users_on_email_address", unique: true });
  });

  await ctx.createTable("webhooks", { force: "cascade" }, (t) => {
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.string("url");
    t.integer("user_id", { null: false });
    t.index(["user_id"], { name: "index_webhooks_on_user_id" });
  });

  await ctx.addForeignKey("active_storage_attachments", "active_storage_blobs", {
    column: "blob_id",
  });
  await ctx.addForeignKey("active_storage_variant_records", "active_storage_blobs", {
    column: "blob_id",
  });
  await ctx.addForeignKey("bans", "users");
  await ctx.addForeignKey("boosts", "messages");
  await ctx.addForeignKey("messages", "rooms");
  await ctx.addForeignKey("messages", "users", { column: "creator_id" });
  await ctx.addForeignKey("push_subscriptions", "users");
  await ctx.addForeignKey("searches", "users");
  await ctx.addForeignKey("sessions", "users");
  await ctx.addForeignKey("webhooks", "users");

  await ctx.createVirtualTable("message_search_index", "fts5", ["body", "tokenize=porter"]);
});
