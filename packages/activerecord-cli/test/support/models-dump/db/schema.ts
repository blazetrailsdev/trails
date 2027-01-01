import { Schema } from "@blazetrails/activerecord";

await Schema.get(8).define({ version: 2026_12_31_000001 }, async (ctx) => {
  await ctx.createTable("authors", { force: "cascade" }, (t) => {
    t.string("name");
  });

  await ctx.createTable("author_profiles", { force: "cascade" }, (t) => {
    t.bigint("author_id", { null: false });
    t.index(["author_id"], { name: "index_author_profiles_on_author_id", unique: true });
  });

  await ctx.createTable("books", { force: "cascade" }, (t) => {
    t.string("title");
    t.bigint("author_id", { null: false });
    t.bigint("editor_id");
  });

  await ctx.createTable("tags", { force: "cascade" }, (t) => {
    t.string("name");
  });

  await ctx.createTable("books_tags", { id: false, force: "cascade" }, (t) => {
    t.bigint("book_id", { null: false });
    t.bigint("tag_id", { null: false });
  });

  await ctx.createTable("book_contributors", { id: false, force: "cascade" }, (t) => {
    t.bigint("book_id", { null: false });
    t.bigint("contributor_id", { null: false });
  });

  await ctx.createTable("mentorships", { id: false, force: "cascade" }, (t) => {
    t.bigint("mentor_id", { null: false });
    t.bigint("student_id", { null: false });
  });

  await ctx.createTable("authors_tags", { id: false, force: "cascade" }, (t) => {
    t.bigint("author_id", { null: false });
    t.bigint("tag_id", { null: false });
  });

  await ctx.createTable("comments", { force: "cascade" }, (t) => {
    t.text("body");
    t.string("subject_type", { null: false });
    t.bigint("subject_id", { null: false });
    t.string("reviewer_type");
    t.bigint("reviewer_id");
    t.integer("status_type");
    t.bigint("status_id");
    t.bigint("author_id", { null: false });
    t.integer("tag_id");
    t.bigint("thread_id");
  });

  await ctx.createTable("subjects", { force: "cascade" }, (t) => {
    t.string("name");
  });

  await ctx.createTable("book_views", { id: false, force: "cascade" }, (t) => {
    t.bigint("book_id", { null: false });
    t.integer("views");
  });

  await ctx.createTable("imports", { id: false, force: "cascade" }, (t) => {
    t.bigint("book_id", { null: false });
    t.bigint("external_id", { null: false });
  });

  await ctx.addForeignKey("author_profiles", "authors", { column: "author_id" });
  await ctx.addForeignKey("books", "authors", { column: "author_id" });
  await ctx.addForeignKey("books", "authors", { column: "editor_id" });
  await ctx.addForeignKey("books_tags", "books", { column: "book_id" });
  await ctx.addForeignKey("books_tags", "tags", { column: "tag_id" });
  await ctx.addForeignKey("book_contributors", "books", { column: "book_id" });
  await ctx.addForeignKey("book_contributors", "authors", { column: "contributor_id" });
  await ctx.addForeignKey("mentorships", "authors", { column: "mentor_id" });
  await ctx.addForeignKey("mentorships", "authors", { column: "student_id" });
  await ctx.addForeignKey("book_views", "books", { column: "book_id" });
});
