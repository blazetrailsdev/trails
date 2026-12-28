import { describe, expect, it } from "vitest";
import { type Changes, WriteQueue } from "../src/host/write-queue.ts";

function queue() {
  const sent: { batch: Changes; answer: () => void; fail: () => void }[] = [];
  const writes = new WriteQueue(
    (batch) =>
      new Promise((resolve, reject) => {
        sent.push({ batch, answer: resolve, fail: () => reject(new Error("the app restarted")) });
      }),
  );
  const write = (changes: Changes) => {
    writes.add(changes);
    writes.flush();
  };
  return { sent, write, writes };
}

describe("WriteQueue", () => {
  it("keeps the newest text when two in-flight writes to one file fail", async () => {
    const { sent, write, writes } = queue();
    write({ "/a.ts": "older", "/b.ts": "b" });
    write({ "/a.ts": "newer" });
    for (const { fail } of sent) fail();
    await writes.settled();
    writes.flush();
    expect(sent[2].batch).toEqual({ "/a.ts": "newer", "/b.ts": "b" });
  });

  it("keeps an edit made after both writes over either", async () => {
    const { sent, write, writes } = queue();
    write({ "/a.ts": "older" });
    write({ "/a.ts": "newer" });
    writes.add({ "/a.ts": "newest" });
    for (const { fail } of sent) fail();
    await writes.settled();
    writes.flush();
    expect(sent[2].batch).toEqual({ "/a.ts": "newest" });
  });

  it("keeps the newest write when it repeats the text of one already answered", async () => {
    const { sent, write, writes } = queue();
    write({ "/a.ts": "first" });
    write({ "/a.ts": "second" });
    write({ "/a.ts": "first" });
    sent[0].answer();
    sent[1].fail();
    sent[2].fail();
    await writes.settled();
    writes.flush();
    expect(sent[3].batch).toEqual({ "/a.ts": "first" });
  });

  it("settles only once the writes sent while it waits are answered", async () => {
    const { sent, write, writes } = queue();
    write({ "/a.ts": "first" });
    let settled = false;
    const waiting = writes.settled().then(() => (settled = true));
    write({ "/a.ts": "second" });
    sent[0].answer();
    await new Promise((resolve) => setTimeout(resolve));
    expect(settled).toBe(false);
    sent[1].answer();
    await waiting;
    expect(settled).toBe(true);
  });

  it("settles when a later write is answered before an earlier one", async () => {
    const { sent, write, writes } = queue();
    write({ "/a.ts": "a" });
    write({ "/b.ts": "b" });
    sent[1].fail();
    setTimeout(sent[0].answer);
    await writes.settled();
    writes.flush();
    expect(sent[2].batch).toEqual({ "/b.ts": "b" });
  });

  it("drops a failed write when a newer one to the file was already answered", async () => {
    const { sent, write, writes } = queue();
    write({ "/a.ts": "older", "/b.ts": "b" });
    write({ "/a.ts": "newer" });
    sent[1].answer();
    setTimeout(sent[0].fail);
    await writes.settled();
    writes.flush();
    expect(sent[2].batch).toEqual({ "/b.ts": "b" });
  });

  it("shows unanswered and pending edits over the image's files", () => {
    const { write, writes } = queue();
    write({ "/a.ts": "sent", "/b.ts": null });
    writes.add({ "/c.ts": "pending" });
    const files = { "/a.ts": "image", "/b.ts": "image" };
    writes.applyTo(files);
    expect(files).toEqual({ "/a.ts": "sent", "/c.ts": "pending" });
  });
});
