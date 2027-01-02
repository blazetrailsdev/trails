import { Schema } from "@blazetrails/activerecord";

await Schema.get(8).define({ version: 2027_01_01_000001 }, async (ctx) => {
  await ctx.createTable("edges", { id: false, force: "cascade" }, (t) => {
    t.integer("source_id", { null: false });
    t.integer("sink_id", { null: false });
  });
});
