// This file is auto-generated from the current state of the database. Instead
// of editing this file, please use the migrations feature of Active Record to
// incrementally modify your database, and then regenerate this schema definition.
//
// This file is the source Trails uses to define your schema when running `bin/trails
// db:schema:load`. When creating a new database, `bin/trails db:schema:load` tends to
// be faster and is potentially less error prone than running all of your
// migrations from scratch. Old migrations may fail to apply correctly if those
// migrations use external dependencies or application code.
//
// It's strongly recommended that you check this file into your version control system.

import { Schema } from "@blazetrails/activerecord";
import type { PostgreSQLAdapter } from "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";

await Schema.get(8.1).define<PostgreSQLAdapter>({ version: 2026_11_19_232445 }, async (ctx) => {
  // These are extensions that must be enabled in order to support this database
  await ctx.enableExtension("pg_catalog.plpgsql");

  await ctx.createTable("posts", { force: "cascade" }, (t) => {
    t.string("title");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
  });
});
