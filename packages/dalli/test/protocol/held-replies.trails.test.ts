import "../helper.js";
import { describe, expect, it } from "vitest";
import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { HeldReplies, type HeldRepliesSocket } from "../../lib/protocol/held-replies.js";
import { ConnectionManager } from "../../lib/protocol/connection-manager.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function sockOf(...reads: (string | null)[]): HeldRepliesSocket {
  return {
    readNonblock() {
      const next = reads.shift();
      if (next === undefined) return ":wait_readable";
      return next === null ? null : encoder.encode(next);
    },
  };
}

describe("Dalli::Protocol::HeldReplies", () => {
  it("holds replies read from the socket and hands them out by line", () => {
    const held = new HeldReplies(1024);

    expect(held.isEmpty()).toBe(true);
    expect(held.readFrom(sockOf("HD\r\nVA 3 \r\nabc\r\n"), 100)).toBeNull();
    expect(held.bytesize()).toBe(16);
    expect(held.nextLineLength()).toEqual([4, true]);
    expect(decoder.decode(held.take(4))).toBe("HD\r\n");
    expect(held.nextLineLength()).toEqual([7, true]);
    expect(held.readFrom(sockOf("EN\r\n"), 100)).toBeNull();
    expect(decoder.decode(held.take(16))).toBe("VA 3 \r\nabc\r\nEN\r\n");
    expect(held.isEmpty()).toBe(true);
  });

  it("returns what read_nonblock returned when nothing arrived, and raises at EOF", () => {
    const held = new HeldReplies(1024);

    expect(held.readFrom(sockOf(), 10)).toBe(":wait_readable");
    expect(() => held.readFrom(sockOf(null), 10)).toThrow(EOFError);
  });

  it("counts lines sent and resets its accounting", () => {
    const held = new HeldReplies(1024);

    expect(held.isCounting()).toBe(false);
    expect(held.countLines("mg a v\r\nmg b v\r\n")).toBe(true);
    expect(held.isCounting()).toBe(true);
    expect(() => held.readFrom(sockOf("EN\r\nEN\r\nEN\r\n"), 16)).toThrow(
      new HeldReplies.Invalid("more replies than requests while they were being sent"),
    );
    held.resetAccounting();
    held.clear();
    expect(held.isCounting()).toBe(false);
    expect(held.isEmpty()).toBe(true);
  });

  it("rejects a value larger than max_value_bytes", () => {
    expect(() => new HeldReplies(2).readFrom(sockOf("VA 3 \r\n"), 100)).toThrow(
      new HeldReplies.Invalid(
        "a value larger than max_response_bytes while a request was being sent",
      ),
    );
  });

  it("rejects a line longer than MAX_LINE_BYTES", () => {
    const held = new HeldReplies(1024);

    expect(() =>
      held.readFrom(sockOf("x".repeat(ConnectionManager.MAX_LINE_BYTES + 1)), 1_000_000),
    ).toThrow(
      new HeldReplies.Invalid(
        `a reply line without CRLF in the first ${ConnectionManager.MAX_LINE_BYTES} bytes`,
      ),
    );
    expect(() => new HeldReplies(1024).readFrom(sockOf("HD\n"), 100)).toThrow(HeldReplies.Invalid);
  });
});
