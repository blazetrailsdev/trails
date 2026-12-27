import { beforeEach, describe, expect, it } from "vitest";
import { Duration } from "@blazetrails/activesupport";
import { Kredis } from "../../lib/kredis.js";
import type { Flag } from "../../lib/types/flag.js";
import { sleep } from "../test-helper.js";

describe("FlagTest", () => {
  let flag: Flag;

  beforeEach(async () => {
    flag = await Kredis.flag("myflag");
  });

  it("mark", async () => {
    expect(await flag.isMarked()).toBeFalsy();

    await flag.mark();
    expect(await flag.isMarked()).toBeTruthy();

    await flag.remove();
    expect(await flag.isMarked()).toBeFalsy();
  });

  it("expiring mark", async () => {
    await flag.mark({ expiresIn: Duration.seconds(1) });
    expect(await flag.isMarked()).toBeTruthy();

    await sleep(0.5);
    expect(await flag.isMarked()).toBeTruthy();

    await sleep(0.6);
    expect(await flag.isMarked()).toBeFalsy();
  });

  it("mark with force", async () => {
    expect(await flag.mark({ expiresIn: Duration.seconds(1), force: false })).toBeTruthy();
    expect(await flag.mark({ expiresIn: Duration.seconds(1) })).toBeTruthy();
    expect(await flag.mark({ expiresIn: Duration.seconds(1), force: true })).toBeTruthy();
    expect(await flag.mark({ expiresIn: Duration.seconds(10), force: false })).toBeFalsy();

    expect(await flag.isMarked()).toBeTruthy();

    await sleep(0.5);
    expect(await flag.isMarked()).toBeTruthy();

    await sleep(0.6);
    expect(await flag.isMarked()).toBeFalsy();
  });
});
