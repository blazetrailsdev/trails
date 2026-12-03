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
import type { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";

await Schema.get(8).define<SQLite3Adapter>({ version: 2026_12_03_000006 }, async (ctx) => {
  await ctx.createTable("authors", { force: "cascade" }, (t) => {
    t.string("name", { null: false });
    t.integer("born");
    t.integer("died");
    t.integer("books_count", { default: 0, null: false });
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["name"], { name: "index_authors_on_name", unique: true });
  });

  await ctx.createTable("books", { force: "cascade" }, (t) => {
    t.integer("author_id", { null: false });
    t.integer("genre_id", { null: false });
    t.string("title", { null: false });
    t.integer("published_year", { null: false });
    t.integer("gutenberg_id", { null: false });
    t.text("description");
    t.integer("reviews_count", { default: 0, null: false });
    t.float("average_rating");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["author_id"], { name: "index_books_on_author_id" });
    t.index(["genre_id"], { name: "index_books_on_genre_id" });
    t.index(["gutenberg_id"], { name: "index_books_on_gutenberg_id", unique: true });
  });

  await ctx.createTable("genres", { force: "cascade" }, (t) => {
    t.string("name", { null: false });
    t.integer("books_count", { default: 0, null: false });
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["name"], { name: "index_genres_on_name", unique: true });
  });

  await ctx.createTable("readers", { force: "cascade" }, (t) => {
    t.string("name", { null: false });
    t.text("bio");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["name"], { name: "index_readers_on_name", unique: true });
  });

  await ctx.createTable("reviews", { force: "cascade" }, (t) => {
    t.integer("book_id", { null: false });
    t.integer("reader_id", { null: false });
    t.integer("rating", { null: false });
    t.text("body");
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["book_id", "reader_id"], {
      name: "index_reviews_on_book_id_and_reader_id",
      unique: true,
    });
    t.index(["book_id"], { name: "index_reviews_on_book_id" });
    t.index(["reader_id"], { name: "index_reviews_on_reader_id" });
  });

  await ctx.createTable("shelvings", { force: "cascade" }, (t) => {
    t.integer("reader_id", { null: false });
    t.integer("book_id", { null: false });
    t.string("shelf", { null: false });
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["book_id"], { name: "index_shelvings_on_book_id" });
    t.index(["reader_id", "book_id"], {
      name: "index_shelvings_on_reader_id_and_book_id",
      unique: true,
    });
    t.index(["reader_id"], { name: "index_shelvings_on_reader_id" });
  });

  await ctx.createTable("taggings", { force: "cascade" }, (t) => {
    t.integer("book_id", { null: false });
    t.integer("tag_id", { null: false });
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["book_id", "tag_id"], { name: "index_taggings_on_book_id_and_tag_id", unique: true });
    t.index(["book_id"], { name: "index_taggings_on_book_id" });
    t.index(["tag_id"], { name: "index_taggings_on_tag_id" });
  });

  await ctx.createTable("tags", { force: "cascade" }, (t) => {
    t.string("name", { null: false });
    t.datetime("created_at", { null: false });
    t.datetime("updated_at", { null: false });
    t.index(["name"], { name: "index_tags_on_name", unique: true });
  });

  await ctx.addForeignKey("books", "authors");
  await ctx.addForeignKey("books", "genres");
  await ctx.addForeignKey("reviews", "books");
  await ctx.addForeignKey("reviews", "readers");
  await ctx.addForeignKey("shelvings", "books");
  await ctx.addForeignKey("shelvings", "readers");
  await ctx.addForeignKey("taggings", "books");
  await ctx.addForeignKey("taggings", "tags");
});
