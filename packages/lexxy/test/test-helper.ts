import { afterAll } from "vitest";
import { I18n, Logger, TopLevel, setTrailsRoot } from "@blazetrails/activesupport";
import { ActiveRecord, Base, Migration, Migrator } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { Trails } from "@blazetrails/trailties";
import { ActionController } from "@blazetrails/actionpack";
import { File } from "@blazetrails/ruby-compat";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { fixtures } from "../../activerecord/test/support/use-fixtures.js";
import { richTexts } from "./fixtures/action_text/rich_texts.js";
import { people } from "./fixtures/people.js";
import { posts } from "./fixtures/posts.js";

const configurations = Base.configurations();
Trails.env = "test";
await import("./dummy/config/environment.js");
export const app = Trails.application!;
await import("../../actiontext/test/support/engine.js");
const { RichText } = await import("@blazetrails/actiontext/rich-text.js");
const { Post } = await import("./dummy/app/models/post.js");
const { Person } = await import("./dummy/app/models/person.js");
Trails.logger = new Logger(null);
setTrailsRoot(TopLevel.Trails!.root()!.toString());
ActionController.Base.prependViewPath([File.expandPath("dummy/app/views", import.meta.dirname)]);

DatabaseTasks.root = TopLevel.Trails!.root()!.toString();

await DatabaseTasks.purge(
  Base.configurations().configsFor({
    envName: String(ActiveRecord.ConnectionHandling.DEFAULT_ENV()),
    name: "primary",
  })!,
);

Migrator.migrationsPaths = [File.expandPath("dummy/db/migrate", import.meta.dirname)];
await Base.establishConnection();
await Base.connectionPool().migrationContext.migrate();
await Migration.maintainTestSchemaBang();
await RichText.loadSchema();
const { ActiveStorage } = await import("@blazetrails/activestorage");
for (const model of [ActiveStorage.Blob, ActiveStorage.Attachment, ActiveStorage.VariantRecord]) {
  (model as typeof Base).resetTableName();
}
await ActiveStorage.Blob!.loadSchema();
await (ActiveStorage.Attachment as unknown as typeof Base).loadSchema();
await Post.loadSchema();
await Person.loadSchema();

I18n.config().enforceAvailableLocales = false;

FixtureSet.fileFixturePath = File.expandPath("fixtures", import.meta.dirname) + "/files";

afterAll(async () => {
  await Base.establishConnection(configurations.configsFor({ envName: "arunit", name: "primary" }));
  Base.configurations(configurations);
});

export function fixturesAll(): Record<string, unknown> {
  return fixtures({
    posts: [Post, posts],
    people: [Person, people],
    action_text_rich_texts: [RichText, richTexts()],
  });
}
