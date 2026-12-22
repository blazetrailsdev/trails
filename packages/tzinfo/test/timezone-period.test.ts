import { describe, expect, it } from "vitest";
import { ArgumentError, NotImplementedError } from "@blazetrails/ruby-compat";
import {
  Timestamp,
  TimestampWithOffset,
  TimezoneOffset,
  TimezonePeriod,
  TimezoneTransition,
} from "../lib/index.js";
import {
  assertEqualWithOffsetAndClass,
  assertEqualWithOffsetAndTimezoneOffset,
  assertRaises,
} from "./support/test-utils.js";

class TestTimezonePeriod extends TimezonePeriod {
  readonly #startTransition: TimezoneTransition | null;
  readonly #endTransition: TimezoneTransition | null;

  override get startTransition(): TimezoneTransition | null {
    return this.#startTransition;
  }

  override get endTransition(): TimezoneTransition | null {
    return this.#endTransition;
  }

  constructor(
    startTransition: TimezoneTransition | null,
    endTransition: TimezoneTransition | null,
    offset: TimezoneOffset,
  ) {
    super(offset);
    this.#startTransition = startTransition;
    this.#endTransition = endTransition;
  }
}

describe("TCTimezonePeriod", () => {
  const std = new TimezoneOffset(-7200, 0, "TEST");
  const dst = new TimezoneOffset(-7200, 3600, "TEST");

  it("initialize", () => {
    const offset = new TimezoneOffset(-7200, 3600, "SPECIAL");
    const p = new TimezonePeriod(offset);
    expect(p.offset).toBe(offset);
  });

  it("initialize nil", () => {
    const error = assertRaises(ArgumentError, () => new TimezonePeriod(null));
    expect(error.message).toMatch(/\boffset\b/);
  });

  it("start transition", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-7200, 3600, "SPECIAL"));
    const error = assertRaises(NotImplementedError, () => p.startTransition);
    expect(error.message).toMatch(/\bstart_transition\b/);
  });

  it("end transition", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-7200, 3600, "SPECIAL"));
    const error = assertRaises(NotImplementedError, () => p.endTransition);
    expect(error.message).toMatch(/\bend_transition\b/);
  });

  it("base utc offset", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-14400, 3600, "TEST"));
    expect(p.baseUtcOffset).toBe(-14400);
  });

  it("utc offset", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-14400, 3600, "TEST"));
    expect(p.utcOffset).toBe(-14400);
  });

  it("std offset", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-14400, 3600, "TEST"));
    expect(p.stdOffset).toBe(3600);
  });

  it("abbreviation", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-14400, 3600, "TEST"));
    expect(p.abbreviation).toBe("TEST");
  });

  it("abbr", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-14400, 3600, "TEST"));
    expect(p.abbr).toBe("TEST");
  });

  it("zone identifier", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-14400, 3600, "TEST"));
    expect(p.zoneIdentifier).toBe("TEST");
  });

  it("observed utc offset", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-14400, 3600, "TEST"));
    expect(p.observedUtcOffset).toBe(-10800);
  });

  it("utc total offset", () => {
    const p = new TimezonePeriod(new TimezoneOffset(-14400, 3600, "TEST"));
    expect(p.utcTotalOffset).toBe(-10800);
  });

  it("dst", () => {
    const p1 = new TimezonePeriod(new TimezoneOffset(-14400, 3600, "TEST"));
    const p2 = new TimezonePeriod(new TimezoneOffset(-14400, 0, "TEST"));

    expect(p1.isDst()).toBe(true);
    expect(p2.isDst()).toBe(false);
  });

  it("starts at bounded", () => {
    const p = new TestTimezonePeriod(new TimezoneTransition(dst, std, 1136073600), null, dst);

    assertEqualWithOffsetAndClass(Timestamp.utc(1136073600), p.startsAt()!);
  });

  it("starts at unbounded", () => {
    const p = new TestTimezonePeriod(null, null, dst);

    expect(p.startsAt()).toBeNull();
  });

  it("ends at bounded", () => {
    const p = new TestTimezonePeriod(null, new TimezoneTransition(std, dst, 1136160000), dst);

    assertEqualWithOffsetAndClass(Timestamp.utc(1136160000), p.endsAt()!);
  });

  it("ends at unbounded", () => {
    const p = new TestTimezonePeriod(null, null, dst);

    expect(p.endsAt()).toBeNull();
  });

  it("local starts at bounded", () => {
    const p = new TestTimezonePeriod(new TimezoneTransition(dst, std, 1136073600), null, dst);

    assertEqualWithOffsetAndTimezoneOffset(
      new TimestampWithOffset(1136073600, 0, -3600).setTimezoneOffset(dst),
      p.localStartsAt()!,
    );
  });

  it("local starts at unbounded", () => {
    const p = new TestTimezonePeriod(null, null, dst);

    expect(p.localStartsAt()).toBeNull();
  });

  it("local ends at bounded", () => {
    const p = new TestTimezonePeriod(null, new TimezoneTransition(std, dst, 1136160000), dst);

    assertEqualWithOffsetAndClass(
      new TimestampWithOffset(1136160000, 0, -3600).setTimezoneOffset(dst),
      p.localEndsAt()!,
    );
  });

  it("local ends at unbounded", () => {
    const p = new TestTimezonePeriod(null, null, dst);

    expect(p.localEndsAt()).toBeNull();
  });
});
