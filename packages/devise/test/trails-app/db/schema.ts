import { Schema } from "@blazetrails/activerecord";

await Schema.define({ version: 20100401102949 }, async (ctx) => {
  await ctx.createTable("admins", { force: true }, (t) => {
    t.string("email");
    t.string("encrypted_password");
    t.string("reset_password_token");
    t.datetime("reset_password_sent_at");
    t.datetime("remember_created_at");
    t.string("confirmation_token");
    t.datetime("confirmed_at");
    t.datetime("confirmation_sent_at");
    t.string("unconfirmed_email");
    t.datetime("locked_at");
    t.boolean("active", { default: false });
    t.datetime("created_at");
    t.datetime("updated_at");
  });

  await ctx.createTable("users", { force: true }, (t) => {
    t.string("username");
    t.string("facebook_token");
    t.string("email", { default: "", null: false });
    t.string("encrypted_password", { default: "", null: false });
    t.string("reset_password_token");
    t.datetime("reset_password_sent_at");
    t.datetime("remember_created_at");
    t.integer("sign_in_count", { default: 0 });
    t.datetime("current_sign_in_at");
    t.datetime("last_sign_in_at");
    t.string("current_sign_in_ip");
    t.string("last_sign_in_ip");
    t.string("confirmation_token");
    t.datetime("confirmed_at");
    t.datetime("confirmation_sent_at");
    t.integer("failed_attempts", { default: 0 });
    t.string("unlock_token");
    t.datetime("locked_at");
    t.datetime("created_at");
    t.datetime("updated_at");
  });
});
