import { Schema } from "@blazetrails/activerecord";
import type { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";

await Schema.get(8.1).define<SQLite3Adapter>({ version: 2026_12_25_000002 }, async (ctx) => {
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

  await ctx.createTable("users", { force: "cascade" }, (t) => {
    t.string("email", { default: "", null: false });
    t.string("encrypted_password", { default: "", null: false });
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["email"], { name: "index_users_on_email", unique: true });
  });
});
