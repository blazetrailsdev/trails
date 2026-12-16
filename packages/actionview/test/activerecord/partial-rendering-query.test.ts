import { beforeEach, describe, it } from "vitest";
import { ActiveRecordTestCase } from "../support/active-record-unit.js";
import { Topic } from "../fixtures/topic.js";
import {
  assertNotification,
  assertNotificationsCount,
} from "@blazetrails/activesupport/testing/notification-assertions";
import { File } from "@blazetrails/ruby-compat";
import { Base } from "../../lib/base.js";
import { FileSystemResolver } from "../../lib/template/resolver.js";

describe("PartialRenderingQueryTest", () => {
  class PartialRenderingQueryTest extends ActiveRecordTestCase {
    declare view: InstanceType<ReturnType<typeof Base.withEmptyTemplateCache>>;

    override setup(): void {
      this.view = Base.withEmptyTemplateCache().withViewPaths(
        [
          new FileSystemResolver(
            File.expandPath("../fixtures", new URL(".", import.meta.url).pathname),
          ),
        ],
        {},
      );
    }
  }

  let tc: PartialRenderingQueryTest;

  beforeEach(async ({ task }) => {
    tc = new PartialRenderingQueryTest(task.name);
    tc.setup();
    await Topic.loadSchema();
  });

  it("render with relation collection", async () => {
    await assertNotificationsCount("sql.active_record", 1, () =>
      assertNotification("sql.active_record", { sql: 'SELECT "topics".* FROM "topics"' }, () =>
        tc.view.render({ partial: "topics/topic", collection: Topic.all() }),
      ),
    );
  });
});
