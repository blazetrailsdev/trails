import { describe, expect, it } from "vitest";
import { Errno, SystemCallError } from "../lib/errno.js";
import { ArgumentError } from "../lib/argument-error.js";
import { StandardError } from "../lib/standard-error.js";
import { rbModName } from "../lib/object.js";

describe("SystemCallError", () => {
  it("is the class of an fs error carrying a code", () => {
    const error = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
    expect(error instanceof SystemCallError).toBe(true);
    expect(error instanceof Errno.ENOTTY).toBe(false);
  });

  it("is not the class of a value that is not an fs error", () => {
    expect(new Error("boom") instanceof SystemCallError).toBe(false);
    expect(({ code: "EACCES" } as unknown) instanceof SystemCallError).toBe(false);
    const bogus = Object.assign(new Error("boom"), { code: "EBOGUS" });
    expect(bogus instanceof SystemCallError).toBe(false);
    expect(bogus instanceof StandardError).toBe(false);
    const coded = Object.assign(new Error("boom"), { code: "ERR_INVALID_ARG_TYPE" });
    expect(coded instanceof SystemCallError).toBe(false);
    expect(Object.assign(new Error("boom"), { code: "23505" }) instanceof SystemCallError).toBe(
      false,
    );
    expect((null as unknown) instanceof SystemCallError).toBe(false);
  });

  it("is the class of its own subclasses", () => {
    expect(new Errno.ENOTTY() instanceof SystemCallError).toBe(true);
    expect(new Errno.ENOTTY() instanceof Errno.ENOTTY).toBe(true);
  });

  it("is the class of an fs error carrying its own code", () => {
    const exists = Object.assign(new Error("EEXIST: file already exists"), { code: "EEXIST" });
    const isDir = Object.assign(new Error("EISDIR: illegal operation"), { code: "EISDIR" });
    expect(exists instanceof Errno.EEXIST).toBe(true);
    expect(exists instanceof Errno.EISDIR).toBe(false);
    expect(isDir instanceof Errno.EISDIR).toBe(true);
    expect(new Errno.EISDIR("doc").message).toBe("Is a directory - doc");
    expect(new Errno.EEXIST().errno).toBe(17);
    const missing = Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" });
    expect(missing instanceof Errno.ENOENT).toBe(true);
    expect(exists instanceof Errno.ENOENT).toBe(false);
    expect(new Errno.ENOENT("db.sqlite3").message).toBe("No such file or directory - db.sqlite3");
    expect(new Errno.ENOENT().errno).toBe(2);
  });
});

describe("Errno::EMFILE", () => {
  it("builds strerror's message and carries errno 24", () => {
    expect(new Errno.EMFILE().message).toBe("Too many open files");
    expect(new Errno.EMFILE("x").message).toBe("Too many open files - x");
    expect(new Errno.EMFILE().errno).toBe(24);
  });

  it("is the class of an fs error carrying its code, and of its subclasses only by prototype", () => {
    const fsError = Object.assign(new Error("EMFILE"), { code: "EMFILE" });
    class Sub extends Errno.EMFILE {}
    expect(fsError instanceof Errno.EMFILE).toBe(true);
    expect(fsError instanceof Sub).toBe(false);
    expect(new Sub() instanceof Errno.EMFILE).toBe(true);
  });
});

describe("Errno::EALREADY", () => {
  it("carries errno 114, and is the class of an error carrying its code", () => {
    const error = new Errno.EALREADY("x");
    expect([error.errno, error.message]).toEqual([114, "Operation already in progress - x"]);
    expect(Object.assign(new Error("x"), { code: "EALREADY" }) instanceof Errno.EALREADY).toBe(
      true,
    );
  });
});

describe("Errno::EINTR", () => {
  it("carries errno 4 and Ruby's message", () => {
    const error = new Errno.EINTR("x");
    expect(error instanceof SystemCallError).toBe(true);
    expect(error.errno).toBe(4);
    expect(error.message).toBe("Interrupted system call - x");
    expect(new Errno.EINTR().message).toBe("Interrupted system call");
  });
});

describe("StandardError", () => {
  it("is the class of an error carrying an errno code, as Errno::* is", () => {
    const fs = Object.assign(new Error("EACCES"), { code: "EACCES" });
    const socket = Object.assign(new Error("ECONNRESET"), { code: "ECONNRESET" });
    expect(fs instanceof StandardError).toBe(true);
    expect(socket instanceof StandardError).toBe(true);
  });

  it("is not the class of an error whose code is not an errno name", () => {
    const node = Object.assign(new Error("bad arg"), { code: "ERR_INVALID_ARG_TYPE" });
    const dns = Object.assign(new Error("again"), { code: "EAI_AGAIN" });
    expect(node instanceof StandardError).toBe(false);
    expect(dns instanceof StandardError).toBe(false);
    expect(new Error("boom") instanceof StandardError).toBe(false);
  });

  it("keeps a subclass check exact", () => {
    const fs = Object.assign(new Error("EACCES"), { code: "EACCES" });
    expect(fs instanceof ArgumentError).toBe(false);
  });
});

describe("Errno", () => {
  it("names each errno class under Errno", () => {
    expect(rbModName(Errno)).toBe("Errno");
    expect(rbModName(Errno.ENOENT)).toBe("Errno::ENOENT");
    expect(rbModName(SystemCallError)).toBe("SystemCallError");
  });
});
