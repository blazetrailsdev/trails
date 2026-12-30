import { File } from "@blazetrails/ruby-compat";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { type Callbacks } from "@blazetrails/activesupport";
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
vite.vitest = await import("vitest");
vite.createServer = (await import("vite")).createServer;
vite.playwright = await import("playwright");
await SystemTestCase.startApplication();
vite.appHost = vite.url!.replace("127.0.0.1", "lexxy.localhost");

export class ApplicationSystemTestCase extends SystemTestCase {
  declare runCallbacks: Included<typeof Callbacks>["runCallbacks"];
  declare allowConsoleMessages: typeof ConsoleHelper.allowConsoleMessages;
  declare isAllowConsoleMessages: typeof ConsoleHelper.isAllowConsoleMessages;
  declare assertNoConsoleMessages: typeof ConsoleHelper.assertNoConsoleMessages;
  declare clearConsoleMessages: typeof ConsoleHelper.clearConsoleMessages;
  declare _consoleMessages?: LogEntry[];
  declare _consoleMessagesAllowed?: boolean;
  declare postsUrl: () => string;
  declare newPostPath: () => string;
  declare newTrixPostPath: () => string;
  declare editTrixPostPath: (post: unknown) => string;
  declare editPostPath: (post: unknown) => string;
  declare newTrixPostUrl: () => string;
  declare editTrixPostUrl: (post: unknown) => string;
  declare newPostUrl: (options?: Record<string, unknown>) => string;
  declare postUrl: (post: unknown) => string;
  declare editPostUrl: (post: unknown, options?: Record<string, unknown>) => string;
}
include(ApplicationSystemTestCase, ConsoleHelper);
ApplicationSystemTestCase.drivenBy("playwright", { using: "chromium" });
