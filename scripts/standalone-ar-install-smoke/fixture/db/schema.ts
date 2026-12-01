export default async function defineSchema(ctx: MigrationContext) {
  await ctx.createTable("users", { force: "cascade" }, (t) => {
    t.string("name", { null: false });
  });
  await ctx.createTable("posts", { force: "cascade" }, (t) => {
    t.string("title", { null: false });
    t.bigint("user_id");
  });
}
