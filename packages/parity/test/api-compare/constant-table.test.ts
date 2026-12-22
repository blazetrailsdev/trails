import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { derivedConstantPath, walkConstants } from "../../lib/api-compare/constant-table.js";

describe("derivedConstantPath", () => {
  it("reads a namespace off the directories, under the package's root", async () => {
    expect(
      await derivedConstantPath("activejob", "queue-adapters/test-adapter.ts", "TestAdapter"),
    ).toBe("ActiveJob::QueueAdapters::TestAdapter");
  });

  it("reads a directory's index.ts as the directory's own namespace", async () => {
    expect(await derivedConstantPath("actionpack", "action-controller/index.ts", "Railties")).toBe(
      "ActionController::Railties",
    );
    expect(await derivedConstantPath("activesupport", "index.ts", "ActiveSupport")).toBe(
      "ActiveSupport",
    );
  });

  it("takes a two-segment root from the package layout", async () => {
    expect(await derivedConstantPath("rack-test", "cookie-jar.ts", "CookieJar")).toBe(
      "Rack::Test::CookieJar",
    );
  });

  it("drops a collapsed directory", async () => {
    expect(
      await derivedConstantPath(
        "activerecord",
        "connection-adapters/abstract/quoting.ts",
        "Quoting",
      ),
    ).toBe("ActiveRecord::ConnectionAdapters::Quoting");
  });

  it("reads an engine's app/ directories as top-level roots", async () => {
    expect(
      await derivedConstantPath(
        "actionmailbox",
        "app/controllers/action-mailbox/base-controller.ts",
        "BaseController",
      ),
    ).toBe("ActionMailbox::BaseController");
  });

  it("nests a second class in its file, or sets it beside the file's own", async () => {
    expect(await derivedConstantPath("actioncable", "server/base.ts", "Config")).toBe(
      "ActionCable::Server::Base::Config",
    );
    expect(await derivedConstantPath("arel", "nodes/binary.ts", "Between")).toBe(
      "Arel::Nodes::Between",
    );
  });

  it("names a renamed class and file by Ruby's cname, and keeps a brand rename", async () => {
    expect(await derivedConstantPath("activemodel", "naming.ts", "ModelName")).toBe(
      "ActiveModel::Name",
    );
    expect(await derivedConstantPath("trailties", "trailtie.ts", "Trailtie")).toBe(
      "Rails::Trailtie",
    );
    expect(
      await derivedConstantPath("actionview", "dependency-tracker/ruby-tracker.ts", "RubyTracker"),
    ).toBe("ActionView::DependencyTracker::RubyTracker");
  });

  it("sets a second class beside the file's own in another siblings package", async () => {
    expect(await derivedConstantPath("activerecord", "errors.ts", "RecordNotFound")).toBe(
      "ActiveRecord::RecordNotFound",
    );
  });

  it("keeps a dotted name's owner and renames each segment", async () => {
    expect(await derivedConstantPath("activemodel", "naming.ts", "ModelName.Foo")).toBe(
      "ActiveModel::Name::Foo",
    );
  });

  it("answers null for a segment cname_for refuses", async () => {
    expect(await derivedConstantPath("mail", "encodings/7bit.ts", "SevenBit")).toBeNull();
  });
});

describe("walkConstants", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("answers a file's seats from the shared cache, by its content", async () => {
    const cache = await fs.mkdtemp(path.join(os.tmpdir(), "constant-seats-"));
    try {
      vi.stubEnv("PARITY_CACHE_DIR", cache);
      vi.stubEnv("API_COMPARE_FORCE", "");
      const walk = async () => {
        vi.resetModules();
        const table = await import("../../lib/api-compare/constant-table.js");
        return table.walkConstants("globalid");
      };
      const parsed = await walk();
      expect(parsed).toEqual(await walkConstants("globalid"));
      const [entry] = (await fs.readdir(cache, { recursive: true })).filter((f) =>
        f.endsWith(".json"),
      );
      const file = path.join(cache, entry);
      expect(await walk()).toEqual(parsed);
      const body = await fs.readFile(file, "utf8");
      await fs.writeFile(file, body.replace('"BaseLocator"', '"Replayed"'));
      const replayed = await walk();
      expect(replayed.has("locator.ts::Replayed")).toBe(true);
      expect(replayed.has("locator.ts::BaseLocator")).toBe(false);
    } finally {
      await fs.rm(cache, { recursive: true, force: true });
    }
  });

  it("walks a package's src and derives each exported class", async () => {
    const rows = await walkConstants("globalid");
    expect(rows.get("locator.ts::BaseLocator")).toBe("GlobalID::Locator::BaseLocator");
  });
});
