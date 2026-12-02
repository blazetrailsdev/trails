await Schema.get(8).define({ version: 2026_01_01_000001 }, async (ctx) => {
  await ctx.createTable("posts", { force: "cascade" }, (t) => {
    t.string("title");
    t.integer("views_count", { null: false });
  });
});
