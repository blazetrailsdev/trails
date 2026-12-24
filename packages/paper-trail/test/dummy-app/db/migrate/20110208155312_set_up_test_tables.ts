import { Base, IrreversibleMigration, Migration } from "@blazetrails/activerecord";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { isPostgres } from "../../config/database.js";

const MYSQL_ADAPTERS = [
  "ActiveRecord::ConnectionAdapters::MysqlAdapter",
  "ActiveRecord::ConnectionAdapters::Mysql2Adapter",
];

const TEXT_BYTES = 1_073_741_823;

export class SetUpTestTables extends Migration.Current {
  async up(): Promise<void> {
    await this.createTable("on_create", { force: true }, (t) => {
      t.string("name", { null: false });
    });
    await this.createTable("on_destroy", { force: true }, (t) => {
      t.string("name", { null: false });
    });
    await this.createTable("on_empty_array", { force: true }, (t) => {
      t.string("name", { null: false });
    });
    await this.createTable("on_touch", { force: true }, (t) => {
      t.string("name", { null: false });
    });
    await this.createTable("on_update", { force: true }, (t) => {
      t.string("name", { null: false });
    });
    await this.createTable("vehicles", { force: true }, (t) => {
      t.string("name", { null: false });
      t.string("type", { null: false });
      t.integer("owner_id");
      t.timestamps({ null: false, limit: 6 });
    });
    await this.createTable("skippers", { force: true }, (t) => {
      t.string("name");
      t.datetime("another_timestamp", { limit: 6 });
      t.timestamps({ null: true, limit: 6 });
    });
    await this.createTable("gizmos", { force: true }, (t) => {
      t.string("name");
      t.timestamps({ null: true, limit: 6 });
    });
    await this.createTable("widgets", { force: true }, (t) => {
      t.string("name");
      t.text("a_text");
      t.integer("an_integer");
      t.float("a_float");
      t.decimal("a_decimal", { precision: 6, scale: 4 });
      t.datetime("a_datetime", { limit: 6 });
      t.time("a_time");
      t.date("a_date");
      t.boolean("a_boolean");
      t.string("type");
      t.timestamps({ null: true, limit: 6 });
    });
    if (isPostgres()) {
      await this.createTable("postgres_users", { force: true }, (t) => {
        t.string("name");
        t.integer("post_ids", { array: true });
        t.datetime("login_times", { array: true, limit: 6 });
        t.timestamps({ null: true, limit: 6 });
      });
    }
    const itemTypeOptions = await this.itemTypeOptions({ null: false });
    const itemSubtypeOptions = await this.itemTypeOptions({ null: true });
    await this.createTable("versions", { ...(await this.versionsTableOptions()) }, (t) => {
      t.string("item_type", itemTypeOptions);
      t.bigint("item_id", { null: false });
      t.string("item_subtype", itemSubtypeOptions);
      t.string("event", { null: false });
      t.string("whodunnit");
      t.text("object", { limit: TEXT_BYTES });
      t.text("object_changes", { limit: TEXT_BYTES });
      t.integer("transaction_id");
      t.datetime("created_at", { limit: 6 });
      t.integer("answer");
      t.string("action");
      t.string("question");
      t.integer("article_id");
      t.string("title");
      t.string("ip");
      t.string("user_agent");
    });
    await this.addIndex("versions", ["item_type", "item_id"]);
    await this.createTable("post_versions", { force: true }, (t) => {
      t.string("item_type", { null: false });
      t.integer("item_id", { null: false });
      t.string("event", { null: false });
      t.string("whodunnit");
      t.text("object");
      t.datetime("created_at", { limit: 6 });
      t.string("ip");
      t.string("user_agent");
    });
    await this.addIndex("post_versions", ["item_type", "item_id"]);
    await this.createTable("comment_versions", { force: true }, (t) => {
      t.string("item_type", { null: false });
      t.integer("item_id", { null: false });
      t.string("event", { null: false });
      t.string("whodunnit", { null: false });
      t.text("object");
      t.datetime("created_at", { limit: 6 });
    });
    await this.addIndex("comment_versions", ["item_type", "item_id"]);
    await this.createTable("no_objects", { force: true }, (t) => {
      t.string("letter", { null: false, limit: 1 });
      t.timestamps({ null: false, limit: 6 });
    });
    await this.createTable("no_object_versions", { force: true }, (t) => {
      t.string("item_type", { null: false });
      t.integer("item_id", { null: false });
      t.string("event", { null: false });
      t.string("whodunnit");
      t.datetime("created_at", { limit: 6 });
      t.text("object_changes", { limit: TEXT_BYTES });
      t.integer("metadatum");
    });
    await this.addIndex("no_object_versions", ["item_type", "item_id"]);
    if (isPostgres()) {
      for (const j of ["json", "jsonb"] as const) {
        const tableName = `${j}_versions`;
        await this.createTable(tableName, { force: true }, (t) => {
          t.string("item_type", { null: false });
          t.bigint("item_id", { null: false });
          t.string("event", { null: false });
          t.string("whodunnit");
          t.column("object", j);
          t.column("object_changes", j);
          t.datetime("created_at", { limit: 6 });
        });
        await this.addIndex(tableName, ["item_type", "item_id"]);
      }
    }
    await this.createTable("not_on_updates", { force: true }, (t) => {
      t.string("name");
      t.timestamps({ null: true, limit: 6 });
    });
    await this.createTable("bananas", { force: true }, (t) => {
      t.timestamps({ null: true, limit: 6 });
    });
    await this.createTable("banana_versions", { force: true }, (t) => {
      t.string("item_type", { null: false });
      t.integer("item_id", { null: false });
      t.string("event", { null: false });
      t.string("whodunnit");
      t.text("object");
      t.datetime("created_at", { limit: 6 });
    });
    await this.addIndex("banana_versions", ["item_type", "item_id"]);
    await this.createTable("wotsits", { force: true }, (t) => {
      t.integer("widget_id");
      t.string("name");
      t.timestamps({ null: true, limit: 6 });
    });
    await this.createTable("fluxors", { force: true }, (t) => {
      t.integer("widget_id");
      t.string("name");
    });
    await this.createTable("whatchamajiggers", { force: true }, (t) => {
      t.string("owner_type");
      t.integer("owner_id");
      t.string("name");
    });
    await this.createTable("articles", { force: true }, (t) => {
      t.string("title");
      t.string("content");
      t.string("abstract");
      t.string("file_upload");
    });
    await this.createTable("books", { force: true }, (t) => {
      t.string("title");
    });
    await this.createTable("authorships", { force: true }, (t) => {
      t.integer("book_id");
      t.integer("author_id");
    });
    await this.createTable("people", { force: true }, (t) => {
      t.string("name");
      t.string("time_zone");
      t.integer("mentor_id");
    });
    await this.createTable("editorships", { force: true }, (t) => {
      t.integer("book_id");
      t.integer("editor_id");
    });
    await this.createTable("editors", { force: true }, (t) => {
      t.string("name");
    });
    await this.createTable("songs", { force: true }, (t) => {
      t.integer("length");
    });
    await this.createTable("posts", { force: true }, (t) => {
      t.string("title");
      t.string("content");
    });
    await this.createTable("comments", { force: true }, (t) => {
      t.string("content");
    });
    await this.createTable("post_with_statuses", { force: true }, (t) => {
      t.integer("status");
      t.timestamps({ null: false, limit: 6 });
    });
    await this.createTable("animals", { force: true }, (t) => {
      t.string("name");
      t.string("species");
    });
    await this.createTable("pets", { force: true }, (t) => {
      t.integer("owner_id");
      t.integer("animal_id");
    });
    await this.createTable("plants", { force: true }, (t) => {
      t.string("species");
    });
    await this.createTable("documents", { force: true }, (t) => {
      t.string("name");
    });
    await this.createTable("legacy_widgets", { force: true }, (t) => {
      t.string("name");
      t.integer("version");
    });
    await this.createTable("things", { force: true }, (t) => {
      t.string("name");
      t.references("person");
    });
    await this.createTable("translations", { force: true }, (t) => {
      t.string("content");
      t.string("draft_status");
      t.string("headline");
      t.string("language_code");
    });
    await this.createTable("gadgets", { force: true }, (t) => {
      t.string("name");
      t.string("brand");
      t.string("color");
      t.timestamps({ null: true, limit: 6 });
    });
    await this.createTable("customers", { force: true }, (t) => {
      t.string("name");
      t.datetime("touched_at", { limit: 6 });
    });
    await this.createTable("orders", { force: true }, (t) => {
      t.integer("customer_id");
      t.string("order_date");
    });
    await this.createTable("line_items", { force: true }, (t) => {
      t.integer("order_id");
      t.string("product");
    });
    await this.createTable("fruits", { force: true }, (t) => {
      t.string("color");
      t.integer("mass");
      t.string("name");
      t.text("supplier");
    });
    await this.createTable("boolits", { force: true }, (t) => {
      t.string("name");
      t.boolean("scoped", { default: true });
    });
    await this.createTable("callback_modifiers", { force: true }, (t) => {
      t.string("some_content");
      t.boolean("deleted", { default: false });
    });
    await this.createTable("chapters", { force: true }, (t) => {
      t.string("name");
    });
    await this.createTable("sections", { force: true }, (t) => {
      t.integer("chapter_id");
      t.string("name");
    });
    await this.createTable("paragraphs", { force: true }, (t) => {
      t.integer("section_id");
      t.string("name");
    });
    await this.createTable("quotations", { force: true }, (t) => {
      t.integer("chapter_id");
    });
    await this.createTable("citations", { force: true }, (t) => {
      t.integer("quotation_id");
    });
    await this.createTable("foo_habtms", { force: true }, (t) => {
      t.string("name");
    });
    await this.createTable("bar_habtms", { force: true }, (t) => {
      t.string("name");
    });
    await this.createTable("bar_habtms_foo_habtms", { force: true, id: false }, (t) => {
      t.integer("foo_habtm_id");
      t.integer("bar_habtm_id");
    });
    await this.addIndex("bar_habtms_foo_habtms", ["foo_habtm_id"]);
    await this.addIndex("bar_habtms_foo_habtms", ["bar_habtm_id"]);
    await this.createTable("custom_primary_key_records", { id: false, force: true }, (t) => {
      t.column("uuid", "string", { primaryKey: true });
      t.string("name");
      t.timestamps({ null: true, limit: 6 });
    });
    await this.createTable("custom_primary_key_record_versions", { force: true }, (t) => {
      t.string("item_type", { null: false });
      t.string("item_id", { null: false });
      t.string("event", { null: false });
      t.string("whodunnit");
      t.text("object");
      t.datetime("created_at", { limit: 6 });
    });
    await this.addIndex("custom_primary_key_record_versions", ["item_type", "item_id"], {
      name: "idx_cust_pk_item",
    });
    await this.createTable("family_lines", {}, (t) => {
      t.integer("parent_id");
      t.integer("grandson_id");
    });
    await this.createTable("families", {}, (t) => {
      t.string("name");
      t.string("type");
      t.string("path_to_stardom");
      t.integer("parent_id");
      t.integer("partner_id");
    });
    await this.createTable("vegetables", { force: true }, (t) => {
      t.string("color");
      t.integer("mass");
      t.string("name");
      t.text("supplier");
    });
    await this.createTable("users", { force: true });
  }

  down(): Promise<void> {
    throw new IrreversibleMigration();
  }

  private async itemTypeOptions({ null: nullable }: { null: boolean }) {
    const opt: { null: boolean; limit?: number } = { null: nullable };
    if (await this.isMysql()) opt.limit = 191;
    return opt;
  }

  private async isMysql(): Promise<boolean> {
    return MYSQL_ADAPTERS.includes(rbModName((await Base.connection)!.constructor)!);
  }

  private async versionsTableOptions() {
    if (await this.isMysql()) {
      return { options: "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci" };
    } else {
      return {};
    }
  }
}
