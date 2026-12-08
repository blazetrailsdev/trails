import { File } from "@blazetrails/ruby-compat";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import type { Callbacks } from "@blazetrails/activesupport";
import type { ConsoleMessage } from "playwright";
import { SystemTestCase } from "@blazetrails/actionpack/system-testing";
import { vite } from "../../actionpack/lib/action-dispatch/system-testing/server.js";
import "../../activerecord/test/support/test-setup-worker-db.js";
import "../../activerecord/test/support/test-setup-dy.js";
import "../../activerecord/test/cases/helper.js";
import "./test-helper.js";
import { ConsoleHelper } from "./test-helpers/console-helper.js";
import "./dummy/app/controllers/posts-controller.js";
import "./dummy/app/controllers/people-controller.js";
import "./dummy/app/controllers/groups-controller.js";
import "./dummy/app/controllers/authenticated-direct-uploads-controller.js";

vite.config.root = File.expandPath("dummy", import.meta.dirname);
vite.config.server.cors = false;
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
  declare _consoleMessages?: ConsoleMessage[];
  declare _consoleMessagesAllowed?: boolean;

  postsUrl(): string {
    return this.methodMissing("postsUrl") as string;
  }

  newPostPath(): string {
    return this.methodMissing("newPostPath") as string;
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
