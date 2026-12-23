import { expect, it } from "vitest";
import type { Generic } from "../helper.js";

export async function pfmerge(t: Generic): Promise<void> {
  await t.r.pfadd("foo", "s1");
  await t.r.pfadd("bar", "s2");

  expect(await t.r.pfmerge("res", "foo", "bar")).toBe(true);
  expect(await t.r.pfcount("res")).toBe(2);
}

export function HyperLogLog(t: Generic, overriddenTests: string[] = []): void {
  const r = () => t.r;

  it("pfadd", async () => {
    expect(await r().pfadd("foo", "s1")).toBe(true);
    expect(await r().pfadd("foo", "s2")).toBe(true);
    expect(await r().pfadd("foo", "s1")).toBe(false);

    expect(await r().pfcount("foo")).toBe(2);
  });

  it("variadic pfadd", async () => {
    expect(await r().pfadd("foo", ["s1", "s2"])).toBe(true);
    expect(await r().pfadd("foo", ["s1", "s2", "s3"])).toBe(true);

    expect(await r().pfcount("foo")).toBe(3);
  });

  it("pfcount", async () => {
    expect(await r().pfcount("foo")).toBe(0);

    expect(await r().pfadd("foo", "s1")).toBe(true);

    expect(await r().pfcount("foo")).toBe(1);
  });

  it("variadic pfcount", async () => {
    expect(await r().pfcount(["{1}foo", "{1}bar"])).toBe(0);

    expect(await r().pfadd("{1}foo", "s1")).toBe(true);
    expect(await r().pfadd("{1}bar", "s1")).toBe(true);
    expect(await r().pfadd("{1}bar", "s2")).toBe(true);

    expect(await r().pfcount("{1}foo", "{1}bar")).toBe(2);
  });

  it("variadic pfcount expanded", async () => {
    expect(await r().pfcount("{1}foo", "{1}bar")).toBe(0);

    expect(await r().pfadd("{1}foo", "s1")).toBe(true);
    expect(await r().pfadd("{1}bar", "s1")).toBe(true);
    expect(await r().pfadd("{1}bar", "s2")).toBe(true);

    expect(await r().pfcount("{1}foo", "{1}bar")).toBe(2);
  });

  if (!overriddenTests.includes("pfmerge")) it("pfmerge", () => pfmerge(t));

  it("variadic pfmerge expanded", async () => {
    await r().pfadd("{1}foo", ["foo", "bar", "zap", "a"]);
    await r().pfadd("{1}bar", ["a", "b", "c", "foo"]);
    expect(await r().pfmerge("{1}baz", "{1}foo", "{1}bar")).toBe(true);
  });
}
