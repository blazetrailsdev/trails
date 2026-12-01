import { Migration } from "@blazetrails/activerecord";

export class CreateInitialSchema extends Migration.get(8.0) {
  async change(): Promise<void> {
    await this.createTable("accounts", { force: "cascade" }, (t) => {
      t.string("name", { null: false });
      t.string("join_code", { null: false });
      t.datetime("created_at", { null: false });
      t.datetime("updated_at", { null: false });
    });

    await this.createTable("action_text_rich_texts", { force: "cascade" }, (t) => {
      t.string("name", { null: false });
      t.text("body");
      t.string("record_type", { null: false });
      t.bigint("record_id", { null: false });
      t.datetime("created_at", { null: false });
      t.datetime("updated_at", { null: false });
      t.index(["record_type", "record_id", "name"], {
        name: "index_action_text_rich_texts_uniqueness",
        unique: true,
      });
    });

    await this.createTable("active_storage_attachments", { force: "cascade" }, (t) => {
      t.string("name", { null: false });
      t.string("record_type", { null: false });
      t.bigint("record_id", { null: false });
      t.bigint("blob_id", { null: false });
      t.datetime("created_at", { null: false });
      t.index(["blob_id"], { name: "index_active_storage_attachments_on_blob_id" });
      t.index(["record_type", "record_id", "name", "blob_id"], {
        name: "index_active_storage_attachments_uniqueness",
        unique: true,
      });
    });

    await this.createTable("active_storage_blobs", { force: "cascade" }, (t) => {
      t.string("key", { null: false });
      t.string("filename", { null: false });
      t.string("content_type");
      t.text("metadata");
      t.string("service_name", { null: false });
      t.bigint("byte_size", { null: false });
      t.string("checksum");
      t.datetime("created_at", { null: false });
      t.index(["key"], { name: "index_active_storage_blobs_on_key", unique: true });
    });

    await this.createTable("active_storage_variant_records", { force: "cascade" }, (t) => {
      t.bigint("blob_id", { null: false });
      t.string("variation_digest", { null: false });
      t.index(["blob_id", "variation_digest"], {
        name: "index_active_storage_variant_records_uniqueness",
        unique: true,
      });
    });

    await this.createTable("boosts", { force: "cascade" }, (t) => {
      t.integer("message_id", { null: false });
      t.integer("booster_id", { null: false });
      t.string("content", { limit: 16, null: false });
      t.datetime("created_at", { null: false });
      t.datetime("updated_at", { null: false });
      t.index(["booster_id"], { name: "index_boosts_on_booster_id" });
      t.index(["message_id"], { name: "index_boosts_on_message_id" });
    });

    await this.createTable("memberships", { force: "cascade" }, (t) => {
      t.integer("room_id", { null: false });
      t.integer("user_id", { null: false });
      t.datetime("created_at", { null: false });
      t.datetime("updated_at", { null: false });
      t.datetime("unread_at");
      t.string("involvement", { default: "mentions" });
      t.integer("connections", { default: 0, null: false });
      t.datetime("connected_at");
      t.index(["room_id", "created_at"], { name: "index_memberships_on_room_id_and_created_at" });
      t.index(["room_id", "user_id"], {
        name: "index_memberships_on_room_id_and_user_id",
        unique: true,
      });
      t.index(["room_id"], { name: "index_memberships_on_room_id" });
      t.index(["user_id"], { name: "index_memberships_on_user_id" });
    });

    await this.createTable("messages", { force: "cascade" }, (t) => {
      t.integer("room_id", { null: false });
      t.integer("creator_id", { null: false });
      t.datetime("created_at", { null: false });
      t.datetime("updated_at", { null: false });
      t.string("client_message_id", { null: false });
      t.index(["creator_id"], { name: "index_messages_on_creator_id" });
      t.index(["room_id"], { name: "index_messages_on_room_id" });
    });

    await this.createTable("push_subscriptions", { force: "cascade" }, (t) => {
      t.integer("user_id", { null: false });
      t.string("endpoint");
      t.string("p256dh_key");
      t.string("auth_key");
      t.datetime("created_at", { null: false });
      t.datetime("updated_at", { null: false });
      t.string("user_agent");
      t.index(["endpoint", "p256dh_key", "auth_key"], {
        name: "idx_on_endpoint_p256dh_key_auth_key_7553014576",
      });
      t.index(["user_id"], { name: "index_push_subscriptions_on_user_id" });
    });

    await this.createTable("rooms", { force: "cascade" }, (t) => {
      t.string("name");
      t.datetime("created_at", { null: false });
      t.datetime("updated_at", { null: false });
      t.string("type", { null: false });
      t.bigint("creator_id", { null: false });
    });

    await this.createTable("searches", { force: "cascade" }, (t) => {
      t.integer("user_id", { null: false });
      t.string("query", { null: false });
      t.datetime("created_at", { null: false });
      t.datetime("updated_at", { null: false });
      t.index(["user_id"], { name: "index_searches_on_user_id" });
    });

    await this.createTable("users", { force: "cascade" }, (t) => {
      t.string("name", { null: false });
      t.datetime("created_at", { null: false });
      t.datetime("updated_at", { null: false });
      t.integer("role", { default: 0, null: false });
      t.string("email_address");
      t.string("password_digest");
      t.boolean("active", { default: true });
      t.index(["email_address"], { name: "index_users_on_email_address", unique: true });
    });

    await this.addForeignKey("active_storage_attachments", "active_storage_blobs", {
      column: "blob_id",
    });
    await this.addForeignKey("active_storage_variant_records", "active_storage_blobs", {
      column: "blob_id",
    });
    await this.addForeignKey("boosts", "messages");
    await this.addForeignKey("messages", "rooms");
    await this.addForeignKey("messages", "users", { column: "creator_id" });
    await this.addForeignKey("push_subscriptions", "users");
    await this.addForeignKey("searches", "users");

    await this.execute(`
      create virtual table message_search_index using fts5(body, tokenize=porter);
    `);
  }
}
