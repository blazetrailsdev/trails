import { File } from "@blazetrails/ruby-compat";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { getEnv, type Callbacks } from "@blazetrails/activesupport";
import { SystemTestCase } from "@blazetrails/actionpack/system-testing";
import { vite } from "../../actionpack/lib/action-dispatch/system-testing/server.js";
import "../../activerecord/test/support/test-setup-worker-db.js";
import "../../activerecord/test/support/test-setup-dy.js";
import "../../activerecord/test/cases/helper.js";
import "./test-helper.js";
import { ConsoleHelper, type LogEntry } from "./test-helpers/console-helper.js";
import "./dummy/app/controllers/posts-controller.js";
import "./dummy/app/controllers/people-controller.js";
import "./dummy/app/controllers/groups-controller.js";
import "./dummy/app/controllers/sandbox-controller.js";
import "./dummy/app/controllers/demo-contents-controller.js";
import "./dummy/app/controllers/trix-posts-controller.js";
import "./dummy/app/helpers/application-helper.js";
import "./dummy/app/controllers/authenticated-direct-uploads-controller.js";

vite.config.root = File.expandPath("dummy", import.meta.dirname);
vite.config.server.cors = false;
vite.config.cacheDir = File.expandPath(
  `../node_modules/.vite/system-${getEnv("VITEST_POOL_ID") ?? "1"}`,
  import.meta.dirname,
);
vite.config.optimizeDeps = { entries: ["app/javascript/*.js"] };
await SystemTestCase.startApplication(
  await import("vitest"),
  await import("vite"),
  await import("playwright"),
);
vite.appHost = vite.url!.replace("127.0.0.1", "lexxy.localhost");

export class ApplicationSystemTestCase extends SystemTestCase {
  declare runCallbacks: Included<typeof Callbacks>["runCallbacks"];
  declare allowConsoleMessages: typeof ConsoleHelper.allowConsoleMessages;
  declare isAllowConsoleMessages: typeof ConsoleHelper.isAllowConsoleMessages;
  declare assertNoConsoleMessages: typeof ConsoleHelper.assertNoConsoleMessages;
  declare clearConsoleMessages: typeof ConsoleHelper.clearConsoleMessages;
  declare _consoleMessages?: LogEntry[];
  declare _consoleMessagesAllowed?: boolean;

  postsUrl(): string {
    return this.methodMissing("postsUrl") as string;
  }

  newPostPath(): string {
    return this.methodMissing("newPostPath") as string;
  }

  newTrixPostPath(): string {
    return this.methodMissing("newTrixPostPath") as string;
  }

  editTrixPostPath(post: unknown): string {
    return this.methodMissing("editTrixPostPath", post) as string;
  }

  editPostPath(post: unknown): string {
    return this.methodMissing("editPostPath", post) as string;
  }

  newTrixPostUrl(): string {
    return this.methodMissing("newTrixPostUrl") as string;
  }

  editTrixPostUrl(post: unknown): string {
    return this.methodMissing("editTrixPostUrl", post) as string;
  }

  newPostUrl(options: Record<string, unknown> = {}): string {
    return this.methodMissing("newPostUrl", options) as string;
  }

  postUrl(post: unknown): string {
    return this.methodMissing("postUrl", post) as string;
  }

  editPostUrl(post: unknown, options: Record<string, unknown> = {}): string {
    return this.methodMissing("editPostUrl", post, options) as string;
  }
}
include(ApplicationSystemTestCase, ConsoleHelper);
ApplicationSystemTestCase.drivenBy("playwright", { using: "chromium" });
