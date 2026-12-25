import { Migration } from "@blazetrails/activerecord";

export class CreateDeviseInvitations extends Migration.get(8.1) {
  async change(): Promise<void> {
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
      t.references("invitable", { polymorphic: true });
      t.references("invited_by", { polymorphic: true });
      t.timestamps();
    });

    await this.addIndex("devise_invitations", "invitation_token", { unique: true });
    await this.addIndex("devise_invitations", ["invitable_type", "invite_key_digest"], {
      name: "index_devise_invitations_on_type_and_invite_key",
    });
  }
}
