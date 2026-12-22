import { Migration } from "@blazetrails/activerecord";

export class CreateTables extends Migration.get(5.0) {
  async change(): Promise<void> {
    await this.createTable("users", (t) => {
      t.string("email", { null: true, default: "" });
      t.string("encrypted_password", { null: true, default: "" });

      t.string("reset_password_token");
      t.datetime("reset_password_sent_at");

      t.string("confirmation_token");
      t.datetime("confirmed_at");
      t.datetime("confirmation_sent_at");
      t.string("unconfirmed_email");

      t.string("username");
      t.integer("profile_id");
      t.boolean("active");

      t.integer("invitation_limit");
      t.integer("invitations_count", { default: 0 });

      t.timestamps({ null: false });
    });

    await this.createTable("devise_invitations", (t) => {
      t.string("invitation_token");
      t.datetime("invitation_created_at");
      t.datetime("invitation_sent_at");
      t.datetime("invitation_accepted_at");
      t.datetime("superseded_at");
      t.string("superseded_reason");
      t.datetime("revoked_at");
      t.datetime("resource_created_at");
      t.json("invite_key", { null: false, default: {} });
      t.string("invite_key_digest", { null: false });
      t.integer("invitable_id");
      t.string("invitable_type");
      t.integer("invited_by_id");
      t.string("invited_by_type");
      t.timestamps();
    });
    await this.addIndex("devise_invitations", "invitation_token", { unique: true });
    await this.addIndex("devise_invitations", ["invitable_type", "invitable_id"]);
    await this.addIndex("devise_invitations", ["invited_by_type", "invited_by_id"]);
    await this.addIndex("devise_invitations", ["invitable_type", "invite_key_digest"], {
      name: "index_devise_invitations_on_type_and_invite_key",
    });

    await this.createTable("admins", (t) => {
      t.string("email", { null: true, default: "" });
      t.string("encrypted_password", { null: true, default: "" });

      t.integer("invitations_count", { default: 0 });
    });
  }
}
