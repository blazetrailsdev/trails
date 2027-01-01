import { describe, expect, it, vi } from "vitest";
import { SQLite3 } from "@blazetrails/sqlite3";
import { engine } from "@blazetrails/sqlite3/engine/better-sqlite3";
import { Dir, getFs } from "@blazetrails/ruby-compat";
import { shiftDates } from "@blazetrails/browser-runtime/app-image.ts";
import { starterImages } from "../scripts/images.ts";
import { EXAMPLES } from "../src/host/examples.ts";
import { expoShim } from "./expo-shim.ts";

const DAY = 86_400_000;
const YEAR = 365 * DAY;

describe("starterImages", () => {
  it("bakes each starter into an app image whose schema names neither image table", async () => {
    vi.stubEnv("RAILS_ENV", "development");
    const images = await starterImages();
    expect(Object.keys(images)).toEqual([
      "images/blog.sqlite",
      "images/bookshelf.sqlite",
      "images/new.sqlite",
      "images/chat.sqlite",
      "images/devise.sqlite",
    ]);
    const fs = getFs();
    const dir = await fs.mkdtemp!(`${Dir.tmpdir()}/trails-image-test-`);
    try {
      for (const [name, open] of [
        ["blog", "app/controllers/posts-controller.ts"],
        ["bookshelf", "app/models/book.ts"],
        ["new", "config/routes.ts"],
        ["chat", "app/controllers/messages-controller.ts"],
        ["devise", "app/controllers/classic-account-controller.ts"],
      ]) {
        const path = `${dir}/${name}.sqlite`;
        await fs.writeFile!(path, images[`images/${name}.sqlite`]);
        const db = new SQLite3.Database(path, { engine });
        expect(await db.execute("PRAGMA application_id")).toEqual([[1414679635]]);
        expect(await db.execute("PRAGMA user_version")).toEqual([[1]]);
        const meta = Object.fromEntries(
          (await db.execute("SELECT key, value FROM trails_meta")) as [string, string][],
        );
        expect(meta).toEqual({
          trails: expect.any(String),
          name,
          open,
          ...(name === "chat"
            ? {
                newest: "messages.created_at",
                sign_in: JSON.stringify(["mara@example.com", "secret123456"]),
                guest_sign_ins: JSON.stringify(EXAMPLES.chat.guestSignIns),
              }
            : {}),
          ...(name === "devise" ? { newest: "admins.created_at" } : {}),
        });
        const versions = (await db.execute("SELECT version FROM schema_migrations")) as unknown[][];
        if (name !== "new") expect(versions.length).toBeGreaterThan(1);
        const names = ((await db.execute("SELECT name FROM sqlar")) as unknown[][]).map(
          (r) => r[0],
        );
        expect(names).toContain(open);
        if (name === "chat") {
          expect(names).toContain("public/vite-playground/.vite/manifest.json");
          expect(names.some((n) => String(n).startsWith("public/vite-dev/"))).toBe(false);
          expect(names).toContain("lib/restricted-http/private-network-guard.ts");
          expect(names).toContain("packages/surfguard/package.json");
          expect(names.some((n) => String(n).startsWith("packages/surfguard/node_modules/"))).toBe(
            false,
          );
          const [[blobs]] = (await db.execute(
            "SELECT COUNT(*) FROM active_storage_blobs",
          )) as number[][];
          const stored = names.filter((n) => String(n).startsWith("storage/files/"));
          expect(blobs).toBeGreaterThan(0);
          const attached = (await db.execute(
            "SELECT b.id, b.metadata FROM active_storage_blobs b JOIN active_storage_attachments a ON a.blob_id = b.id WHERE a.record_type = 'Message' AND b.content_type LIKE 'image/%'",
          )) as [number, string][];
          expect(attached).not.toEqual([]);
          const variants = (await db.execute(
            "SELECT blob_id FROM active_storage_variant_records",
          )) as number[][];
          for (const [id, metadata] of attached) {
            expect(JSON.parse(metadata)).toMatchObject({
              width: expect.any(Number),
              height: expect.any(Number),
            });
            expect(variants).toContainEqual([id]);
          }
          expect(stored).toHaveLength(blobs);
          expect(await db.execute("SELECT COUNT(*) FROM messages")).not.toEqual([[0]]);
        }
        if (name === "devise") {
          expect(names).toContain("config/environments/playground.ts");
          expect(names).toContain("public/gallery.css");
          expect(names).toContain("public/vite-playground/.vite/manifest.json");
          expect(names.some((n) => /^public\/vite(-(dev|test))?\//.test(String(n)))).toBe(false);
          const image = new SQLite3.Database(path, { engine, resultsAsHash: true });
          await shiftDates(expoShim(image), new Date(Date.now() + YEAR));
          const [admin] = (await image.execute(
            "SELECT password_changed_at, last_activity_at, expired_at FROM admins",
          )) as Record<string, string | null>[];
          image.close();
          expect(Date.parse(`${admin.password_changed_at}Z`)).toBeGreaterThan(
            Date.now() + YEAR - DAY,
          );
          expect(admin).toMatchObject({ last_activity_at: null, expired_at: null });
        }
        const [[schema]] = (await db.execute(
          "SELECT data FROM sqlar WHERE name = 'db/schema.ts'",
        )) as unknown[][];
        const text = new TextDecoder().decode(schema as Uint8Array);
        if (name !== "new") expect(text).toContain("createTable");
        expect(text).not.toMatch(/sqlar|trails_meta/);
        db.close();
      }
    } finally {
      vi.unstubAllEnvs();
      await fs.rm!(dir, { recursive: true, force: true });
    }
  }, 600_000);
});
