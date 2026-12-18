import { describe, expect, it } from "vitest";
import { minutes } from "@blazetrails/activesupport";
import { ArgumentError, Digest, Dir, File, StringIO } from "@blazetrails/ruby-compat";
import { base58 } from "@blazetrails/activesupport";
import { Current } from "../../lib/app/models/active-storage/current.js";
import { InvalidKeyError } from "../../lib/errors.js";
import { Filename } from "../../lib/app/models/active-storage/filename.js";
import { Service } from "../../lib/service.js";
import "../../lib/service/configurator.js";
import type { DiskService } from "../../lib/service/disk-service.js";
import { SharedServiceTests } from "./shared-service-tests.js";

const tmpConfig = { tmp: { service: "Disk", root: File.join(Dir.tmpdir(), "active_storage") } };
const SERVICE = Service.configure("tmp", tmpConfig) as DiskService;

describe("ActiveStorage::Service::DiskServiceTest", () => {
  const ctx = SharedServiceTests(SERVICE);

  it("name", () => {
    expect(ctx.service.name).toBe("tmp");
  });

  it("url_for_direct_upload", async () => {
    const originalUrlOptions = { ...ctx.routes.defaultUrlOptions };
    Object.assign(ctx.routes.defaultUrlOptions, {
      protocol: "http",
      host: "test.example.com",
      port: 3001,
    });

    const key = base58(24);
    const data = "Something else entirely!";
    const checksum = Digest.MD5.base64digest(data);

    try {
      expect(
        await ctx.service.urlForDirectUpload(key, {
          expiresIn: minutes(5),
          contentType: "text/plain",
          contentLength: data.length,
          checksum: checksum,
        }),
      ).toMatch(/^https:\/\/example.com\/trails\/active_storage\/disk\/.*$/);
    } finally {
      ctx.routes.defaultUrlOptions = originalUrlOptions;
    }
  });

  it("URL generation", async () => {
    const originalUrlOptions = { ...ctx.routes.defaultUrlOptions };
    Object.assign(ctx.routes.defaultUrlOptions, {
      protocol: "http",
      host: "test.example.com",
      port: 3001,
    });
    try {
      expect(
        await ctx.service.url(ctx.key, {
          expiresIn: minutes(5),
          disposition: "inline",
          filename: new Filename("avatar.png"),
          contentType: "image/png",
        }),
      ).toMatch(/^https:\/\/example.com\/trails\/active_storage\/disk\/.*\/avatar\.png$/);
    } finally {
      ctx.routes.defaultUrlOptions = originalUrlOptions;
    }
  });

  it("URL generation without ActiveStorage::Current.url_options set", async () => {
    Current.urlOptions = null;

    const error = await ctx.service
      .url(ctx.key, {
        expiresIn: minutes(5),
        disposition: "inline",
        filename: new Filename("avatar.png"),
        contentType: "image/png",
      })
      .then(
        () => null,
        (e: unknown) => e,
      );
    expect(() => {
      throw error;
    }).toThrow(ArgumentError);

    expect((error as Error).message).toBe(
      "Cannot generate URL for avatar.png using Disk service, please set ActiveStorage::Current.url_options.",
    );
  });

  it("URL generation keeps working with ActiveStorage::Current.host set", async () => {
    Current.urlOptions = { host: "https://example.com" };

    const originalUrlOptions = { ...ctx.routes.defaultUrlOptions };
    Object.assign(ctx.routes.defaultUrlOptions, {
      protocol: "http",
      host: "test.example.com",
      port: 3001,
    });
    try {
      expect(
        await ctx.service.url(ctx.key, {
          expiresIn: minutes(5),
          disposition: "inline",
          filename: new Filename("avatar.png"),
          contentType: "image/png",
        }),
      ).toMatch(/^http:\/\/example.com:3001\/trails\/active_storage\/disk\/.*\/avatar\.png$/);
    } finally {
      ctx.routes.defaultUrlOptions = originalUrlOptions;
    }
  });

  it("headers_for_direct_upload generation", () => {
    expect(
      ctx.service.headersForDirectUpload(ctx.key, { contentType: "application/json" }),
    ).toEqual({ "Content-Type": "application/json" });
  });

  it("root", () => {
    expect(ctx.service.root).toBe(tmpConfig.tmp.root);
  });

  it("path_for raises InvalidKeyError for basic traversal", () => {
    expect(() => ctx.service.pathFor("../../etc/cron.d/evil")).toThrow(InvalidKeyError);
  });

  it("path_for raises InvalidKeyError for deep traversal", () => {
    expect(() => ctx.service.pathFor("../../../../../etc/shadow")).toThrow(InvalidKeyError);
  });

  it("path_for raises InvalidKeyError for sibling directory bypass", () => {
    const originalRoot = ctx.service.root;
    try {
      ctx.service.root = File.join(Dir.tmpdir(), "active_store");
      expect(() => ctx.service.pathFor("../../../../tmp/store_backup/secret")).toThrow(
        InvalidKeyError,
      );
    } finally {
      ctx.service.root = originalRoot;
    }
  });

  it("path_for raises InvalidKeyError for null byte injection", () => {
    expect(() => ctx.service.pathFor("validkey\x00.jpg")).toThrow(InvalidKeyError);
  });

  it("path_for raises InvalidKeyError for null byte with traversal", () => {
    expect(() => ctx.service.pathFor("../../etc/passwd\x00.jpg")).toThrow(InvalidKeyError);
  });

  it("path_for raises InvalidKeyError for empty key", () => {
    expect(() => ctx.service.pathFor("")).toThrow(InvalidKeyError);

    expect(() => ctx.service.pathFor(null as unknown as string)).toThrow(InvalidKeyError);
  });

  it("path_for raises InvalidKeyError for single dot segment", () => {
    expect(() => ctx.service.pathFor("avatars/./123")).toThrow(InvalidKeyError);
  });

  it("path_for raises InvalidKeyError for double dot mid-path", () => {
    expect(() => ctx.service.pathFor("avatars/../users/123")).toThrow(InvalidKeyError);
  });

  it("path_for raises InvalidKeyError for key whose folder_for output escapes root", () => {
    expect(() => ctx.service.pathFor("....payload")).toThrow(InvalidKeyError);
  });

  it("path_for raises InvalidKeyError for short key whose folder_for output escapes root", () => {
    expect(() => ctx.service.pathFor("..something")).toThrow(InvalidKeyError);
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either" — a JS string cannot be UTF-16LE-tagged.
  it.skip("path_for raises InvalidKeyError for non-ASCII-compatible encoded key", () => {
    expect(() => ctx.service.pathFor("abc")).toThrow(InvalidKeyError);
  });

  it("path_for returns path within root for alternate secure random key", () => {
    const key = base58(24);
    const path = ctx.service.pathFor(key);
    expect(path.startsWith(File.expandPath(ctx.service.root) + "/")).toBeTruthy();
  });

  it("path_for returns path within root for a slash-containing key", () => {
    const path = ctx.service.pathFor("avatars/123/photo");
    expect(path.startsWith(File.expandPath(ctx.service.root) + "/")).toBeTruthy();
  });

  it("delete_prefixed raises InvalidKeyError for traversal prefix", async () => {
    await expect(ctx.service.deletePrefixed("../../etc/cron.d/")).rejects.toThrow(InvalidKeyError);
  });

  it("path_for escapes all glob metacharacters", () => {
    const escape = (path: string) => ctx.service["escapeGlobMetacharacters"](path);
    expect(escape("[")).toBe("\\[");
    expect(escape("]")).toBe("\\]");
    expect(escape("*")).toBe("\\*");
    expect(escape("?")).toBe("\\?");
    expect(escape("{")).toBe("\\{");
    expect(escape("}")).toBe("\\}");
    expect(escape("\\")).toBe("\\\\");
    expect(escape("hello")).toBe("hello");
    expect(escape("/path/to/[brackets]/file")).toBe("/path/to/\\[brackets\\]/file");
  });

  it("delete_prefixed with glob metacharacters only deletes matching files", async () => {
    const baseKey = base58(24);
    const bracketKey = `${baseKey}[1]/file`;
    const plainKey = `${baseKey}1/file`;
    try {
      await ctx.service.upload(bracketKey, new StringIO("bracket"));
      await ctx.service.upload(plainKey, new StringIO("plain"));

      await ctx.service.deletePrefixed(`${baseKey}[1]/`);

      expect(await ctx.service.isExist(plainKey)).toBeTruthy();
      expect(await ctx.service.isExist(bracketKey)).toBeFalsy();
    } finally {
      await ctx.service.delete(bracketKey).catch(() => null);
      await ctx.service.delete(plainKey).catch(() => null);
    }
  });

  it("delete_prefixed with trailing slash only deletes files inside the directory", async () => {
    const baseKey = base58(24);
    const insideKey = `${baseKey}/file`;
    const siblingKey = `${baseKey}_sibling`;
    try {
      await ctx.service.upload(insideKey, new StringIO("inside"));
      await ctx.service.upload(siblingKey, new StringIO("sibling"));

      await ctx.service.deletePrefixed(`${baseKey}/`);

      expect(await ctx.service.isExist(siblingKey)).toBeTruthy();
      expect(await ctx.service.isExist(insideKey)).toBeFalsy();
    } finally {
      await ctx.service.delete(insideKey).catch(() => null);
      await ctx.service.delete(siblingKey).catch(() => null);
    }
  });

  it("can change root", () => {
    const tmpPath2 = File.join(Dir.tmpdir(), "active_storage_2");
    try {
      ctx.service.root = tmpPath2;

      expect(ctx.service.root).toBe(tmpPath2);
    } finally {
      ctx.service.root = tmpConfig.tmp.root;
    }
  });
});
