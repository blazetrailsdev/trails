import { describe, expect, it } from "vitest";
import { pushedCommits } from "../lib/pre-push.js";

const SHA = "a".repeat(40);
const ZERO = "0".repeat(40);

describe("pushedCommits", () => {
  it("keeps branch pushes, once each, and drops deletions and tags", () => {
    expect(
      pushedCommits(
        [
          `refs/heads/a ${SHA} refs/heads/a ${ZERO}`,
          `HEAD ${SHA} refs/heads/b ${ZERO}`,
          `(delete) ${ZERO} refs/heads/c ${SHA}`,
          `refs/tags/v1 ${"b".repeat(40)} refs/tags/v1 ${ZERO}`,
          "",
        ].join("\n"),
      ),
    ).toEqual([SHA]);
  });
});
