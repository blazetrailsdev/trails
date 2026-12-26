import { describe, expect, it, vi } from "vitest";
import { text } from "@blazetrails/browser-runtime/app-image.ts";
import { messageFile, messageResponse } from "@blazetrails/browser-runtime/messages.ts";
import open, { onOpen, openApp } from "@blazetrails/browser-runtime/shims/open.ts";
import { VirtualFs } from "@blazetrails/browser-runtime/vfs.ts";

const DIR = "/tmp/letter-opener/1766_abc";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00]);

const vfs = new VirtualFs({
  [`${DIR}/rich.html`]: "<title>Hello</title>",
  [`${DIR}/plain.html`]: "<pre>Hello</pre>",
  [`${DIR}/attachments/a photo.PNG`]: PNG,
  [`${DIR}/attachments/notes.txt`]: "é",
  [`${DIR}/attachments/data`]: "raw",
  "/tmp/local_secret.txt": "secret",
  "/tmp/letter-opener-other/rich.html": "other",
  "/config/database.ts": "database",
});

describe("messageResponse", () => {
  it.each([
    [`${DIR}/rich.html`, "text/html; charset=utf-8", "<title>Hello</title>"],
    [`${DIR}/plain.html`, "text/html; charset=utf-8", "<pre>Hello</pre>"],
    [`${DIR}/attachments/a%20photo.PNG`, "image/png", PNG],
    [`${DIR}/attachments/notes.txt`, "text/plain; charset=utf-8", "é"],
    [`${DIR}/attachments/data`, "application/octet-stream", "raw"],
  ])("serves %s", (path, contentType, body) => {
    expect(messageResponse(vfs, path)).toEqual({ status: 200, contentType, body });
  });

  it.each([
    "/tmp/local_secret.txt",
    "/tmp/letter-opener-other/rich.html",
    "/config/database.ts",
    "/tmp/letter-opener/",
    DIR,
    `${DIR}/missing.html`,
    "/tmp/letter-opener/../local_secret.txt",
    "/tmp/letter-opener/..%2Flocal_secret.txt",
    "/tmp/letter-opener/%2e%2e/%2e%2e/config/database.ts",
    "/tmp/letter-opener/%2Fconfig/database.ts",
    "/tmp/letter-opener/%E0%A4%A",
  ])("does not serve %s", (path) => {
    expect(messageResponse(vfs, path).status).toBe(404);
  });
});

describe("open", () => {
  it("hands over the file and resolves to an exit code", async () => {
    const opener = vi.fn();
    onOpen(opener);
    expect(await open(`${DIR}/rich.html`)).toEqual({ exitCode: 0 });
    expect(await openApp(`file://${DIR}/attachments/a%20photo.PNG`)).toEqual({ exitCode: 0 });
    expect(opener.mock.calls).toEqual([[`${DIR}/rich.html`], [`${DIR}/attachments/a photo.PNG`]]);
    await expect(open("https://example.com/")).rejects.toThrow("opens files of the app only");
  });

  it("finds only messages", () => {
    expect(messageFile(vfs, `${DIR}/rich.html`)).toBe(`${DIR}/rich.html`);
    expect(messageFile(vfs, "/config/database.ts")).toBeNull();
  });
});

describe("text", () => {
  it("leaves an attachment's bytes as they are", () => {
    expect(text(PNG)).toBe(PNG);
    expect(text(new TextEncoder().encode("é"))).toBe("é");
    const csv = new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x2c, 0x62]);
    expect(new TextEncoder().encode(text(csv) as string)).toEqual(csv);
  });
});
