import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Duration, include, type Extended } from "@blazetrails/activesupport";
import { assertChanges, assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { freezeTime, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { Date as RubyDate, Time } from "@blazetrails/date";
import { BigDecimal, toD } from "@blazetrails/ruby-compat/big-decimal";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Attributes, Kredis } from "../lib/kredis.js";
import type { Counter } from "../lib/types/counter.js";
import type { Enum, EnumPredicates } from "../lib/types/enum.js";
import type { Flag } from "../lib/types/flag.js";
import type { Hash } from "../lib/types/hash.js";
import type { Limiter } from "../lib/types/limiter.js";
import type { List } from "../lib/types/list.js";
import type { OrderedSet } from "../lib/types/ordered-set.js";
import type { Proxy } from "../lib/types/proxy.js";
import type { Scalar } from "../lib/types/scalar.js";
import type { Set } from "../lib/types/set.js";
import type { Slots } from "../lib/types/slots.js";
import type { UniqueList } from "../lib/types/unique-list.js";
import { sleep, times } from "./test-helper.js";

type Reader<T> = () => Promise<T>;

interface PersonAttributes {
  anything: Reader<Proxy>;
  nothing: Reader<Proxy>;
  something: Reader<Proxy>;
  names: Reader<List>;
  namesWithCustomKeyViaLambda: Reader<List>;
  namesWithCustomKeyViaMethod: Reader<List>;
  namesWithDefaultViaLambda: Reader<List>;
  skills: Reader<UniqueList>;
  skillsWithDefaultViaLambda: Reader<UniqueList>;
  readingList: Reader<OrderedSet>;
  special: Reader<Flag>;
  isSpecial: Reader<boolean>;
  temporarySpecial: Reader<Flag>;
  address: Reader<Scalar>;
  addressWithDefaultViaLambda: Reader<Scalar>;
  age: Reader<Scalar>;
  ageWithDefaultViaLambda: Reader<Scalar>;
  salary: Reader<Scalar>;
  salaryWithDefaultViaLambda: Reader<Scalar>;
  lastSeenAt: Reader<Scalar>;
  lastSeenAtWithDefaultViaLambda: Reader<Scalar>;
  height: Reader<Scalar>;
  heightWithDefaultViaLambda: Reader<Scalar>;
  morning: Reader<Enum & EnumPredicates<"bright" | "blue" | "black">>;
  eyeColorWithDefaultViaLambda: Reader<Enum & EnumPredicates<"hazel" | "blue" | "brown">>;
  attention: Reader<Slots>;
  meetings: Reader<Slots>;
  vacations: Reader<Set>;
  vacationsWithDefaultViaLambda: Reader<Set>;
  settings: Reader<Scalar>;
  settingsWithDefaultViaLambda: Reader<Scalar>;
  amount: Reader<Counter>;
  amountWithDefaultViaLambda: Reader<Counter>;
  expiringAmount: Reader<Counter>;
  temporaryPassword: Reader<Scalar>;
  highScores: Reader<Hash>;
  highScoresWithDefaultViaLambda: Reader<Hash>;
  onboarded: Reader<Scalar>;
  adultWithDefaultViaLambda: Reader<Scalar>;
  updateLimit: Reader<Limiter>;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Person extends PersonAttributes {}

class Person {
  static {
    include(this, Attributes);
    Object.defineProperty(this, "name", { value: "Person" });

    const klass = this as unknown as Extended<typeof Attributes.ClassMethods>;
    klass.kredisProxy("anything");
    klass.kredisProxy("nothing", { key: "something:else" });
    klass.kredisProxy("something", { key: (p: Person) => `person:${p.id}:something` });
    klass.kredisList("names");
    klass.kredisList("namesWithCustomKeyViaLambda", {
      key: (p: Person) => `person:${p.id}:names_customized`,
    });
    klass.kredisList("namesWithCustomKeyViaMethod", { key: ":generateKey" });
    klass.kredisList("namesWithDefaultViaLambda", { default: (p: Person) => ["Random", p.name] });
    klass.kredisUniqueList("skills", { limit: 2 });
    klass.kredisUniqueList("skillsWithDefaultViaLambda", {
      default: (p: Person) => ["Random", "Random", p.name],
    });
    klass.kredisOrderedSet("readingList", { limit: 2 });
    klass.kredisFlag("special");
    klass.kredisFlag("temporarySpecial", { expiresIn: Duration.seconds(1) });
    klass.kredisString("address");
    klass.kredisString("addressWithDefaultViaLambda", { default: (p: Person) => p.name });
    klass.kredisInteger("age");
    klass.kredisInteger("ageWithDefaultViaLambda", {
      default: (p: Person) => RubyDate.today().year - Number(p.birthdate.year),
    });
    klass.kredisDecimal("salary");
    klass.kredisDecimal("salaryWithDefaultViaLambda", {
      default: (p: Person) => p.hourlyWage * 40 * 52,
    });
    klass.kredisDatetime("lastSeenAt");
    klass.kredisDatetime("lastSeenAtWithDefaultViaLambda", { default: (p: Person) => p.lastLogin });
    klass.kredisFloat("height");
    klass.kredisFloat("heightWithDefaultViaLambda", {
      default: (p: Person) => JSON.parse(p.anthropometry).height,
    });
    klass.kredisEnum("morning", { values: ["bright", "blue", "black"], default: "bright" });
    klass.kredisEnum("eyeColorWithDefaultViaLambda", {
      values: ["hazel", "blue", "brown"],
      default: (p: Person) => ({ ha: "hazel", bl: "blue", br: "brown" })[p.eyeColor],
    });
    klass.kredisSlot("attention");
    klass.kredisSlots("meetings", { available: 3 });
    klass.kredisSet("vacations");
    klass.kredisSet("vacationsWithDefaultViaLambda", {
      default: (p: Person) =>
        JSON.parse(p.vacationDestinations).map((location: { city: string }) => location.city),
    });
    klass.kredisJson("settings");
    klass.kredisJson("settingsWithDefaultViaLambda", {
      default: (p: Person) => ({ ...JSON.parse(p.anthropometry), eye_color: p.eyeColor }),
    });
    klass.kredisCounter("amount");
    klass.kredisCounter("amountWithDefaultViaLambda", {
      default: (p: Person) => RubyDate.today().year - Number(p.birthdate.year),
    });
    klass.kredisCounter("expiringAmount", { expiresIn: Duration.seconds(1) });
    klass.kredisString("temporaryPassword", { expiresIn: Duration.seconds(1) });
    klass.kredisHash("highScores", { typed: "integer" });
    klass.kredisHash("highScoresWithDefaultViaLambda", {
      typed: "integer",
      default: (p: Person) => ({ high_score: Math.max(...JSON.parse(p.scores)) }),
    });
    klass.kredisBoolean("onboarded");
    klass.kredisBoolean("adultWithDefaultViaLambda", {
      default: (p: Person) => RubyDate.today().year - Number(p.birthdate.year) >= 18,
    });
    klass.kredisLimiter("updateLimit", { limit: 3, expiresIn: Duration.seconds(1) });
  }

  get id(): number {
    return 8;
  }

  get name(): string {
    return "Jason";
  }

  get birthdate(): RubyDate {
    return new RubyDate(RubyDate.today()).minus(Duration.years(25)) as RubyDate;
  }

  get anthropometry(): string {
    return JSON.stringify({ height: 73.2, weight: 182.4 });
  }

  get eyeColor(): "ha" | "bl" | "br" {
    return "ha";
  }

  get scores(): string {
    return JSON.stringify([10, 28, 2, 7]);
  }

  get hourlyWage(): number {
    return 15.26;
  }

  get lastLogin(): Time {
    return new Time(2002, 10, 31, 2, 2, 2, "+02:00");
  }

  get vacationDestinations(): string {
    return JSON.stringify([
      { city: "Paris", region: "Île-de-France", country: "FR" },
      { city: "Paris", region: "Texas", country: "US" },
    ]);
  }

  async updateBang(): Promise<void> {
    if (await (await this.updateLimit()).isExceeded()) {
      throw new Error("Limiter exceeded");
    } else {
      await (await this.updateLimit()).poke();
    }
  }

  generateKey(): string {
    return "some-generated-key";
  }
}

class MissingIdPerson {
  static {
    include(this, Attributes);
    Object.defineProperty(this, "name", { value: "MissingIdPerson" });

    const klass = this as unknown as Extended<typeof Attributes.ClassMethods>;
    klass.kredisProxy("anything");
    klass.kredisProxy("nothing", { key: "something:else" });
  }

  declare anything: Reader<Proxy>;
  declare nothing: Reader<Proxy>;
}

describe("AttributesTest", () => {
  let person: Person;

  beforeEach(() => {
    person = new Person();
  });

  function withoutDefaultBigDecimalFormat(): void {
    const toString = BigDecimal.prototype.toString;
    vi.spyOn(BigDecimal.prototype, "toString").mockImplementation(function (
      this: BigDecimal,
      format = "E",
    ) {
      return toString.call(this, format);
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
    travelBack();
  });

  it("proxy", async () => {
    await (await person.anything()).set("something");
    expect(await (await person.anything()).get()).toEqual("something");
  });

  it("proxy with custom string key", async () => {
    await (await person.nothing()).set("everything");
    expect(await (await Kredis.redis()).get(Kredis.namespacedKey("something:else"))).toEqual(
      "everything",
    );
  });

  it("proxy with custom proc key", async () => {
    await (await person.something()).set("everything");
    expect(await (await Kredis.redis()).get(Kredis.namespacedKey("person:8:something"))).toEqual(
      "everything",
    );
  });

  it("list", async () => {
    await (await person.names()).append(["david", "kasper"]);
    expect(await (await person.names()).elements()).toEqual(["david", "kasper"]);
  });

  it("list with custom proc key", async () => {
    await (await person.namesWithCustomKeyViaLambda()).append(["david", "kasper"]);
    expect(
      await (await Kredis.redis()).lrange(Kredis.namespacedKey("person:8:names_customized"), 0, -1),
    ).toEqual(["david", "kasper"]);
  });

  it("list with custom method key", async () => {
    await (await person.namesWithCustomKeyViaMethod()).append(["david", "kasper"]);
    expect(
      await (await Kredis.redis()).lrange(Kredis.namespacedKey("some-generated-key"), 0, -1),
    ).toEqual(["david", "kasper"]);
  });

  it("list with default proc value", async () => {
    expect(await (await person.namesWithDefaultViaLambda()).elements()).toEqual([
      "Random",
      "Jason",
    ]);
    expect(
      await (
        await Kredis.redis()
      ).lrange(Kredis.namespacedKey("people:8:namesWithDefaultViaLambda"), 0, -1),
    ).toEqual(["Random", "Jason"]);
  });

  it("unique list", async () => {
    await (await person.skills()).prepend(["trolling", "photography"]);
    await (await person.skills()).prepend("racing");
    await (await person.skills()).prepend("racing");
    expect(await (await person.skills()).elements()).toEqual(["racing", "photography"]);
  });

  it("unique list with default proc value", async () => {
    expect(await (await person.skillsWithDefaultViaLambda()).elements()).toEqual([
      "Random",
      "Jason",
    ]);
    expect(
      await (
        await Kredis.redis()
      ).lrange(Kredis.namespacedKey("people:8:skillsWithDefaultViaLambda"), 0, -1),
    ).toEqual(["Random", "Jason"]);
  });

  it("ordered set", async () => {
    await (await person.readingList()).prepend(["rework", "shapeup", "remote"]);
    expect(await (await person.readingList()).elements()).toEqual(["remote", "shapeup"]);
  });

  it("flag", async () => {
    expect(await person.isSpecial()).toBeFalsy();

    await (await person.special()).mark();
    expect(await person.isSpecial()).toBeTruthy();

    await (await person.special()).remove();
    expect(await person.isSpecial()).toBeFalsy();
  });

  it("string", async () => {
    expect(await (await person.address()).isAssigned()).toBeFalsy();

    await (await person.address()).setValue("Copenhagen");
    expect(await (await person.address()).isAssigned()).toBeTruthy();
    expect(await (await person.address()).toString()).toEqual("Copenhagen");

    await (await person.address()).clear();
    expect(await (await person.address()).isAssigned()).toBeFalsy();
  });

  it("string with default proc value", async () => {
    expect(await (await person.addressWithDefaultViaLambda()).toString()).toEqual("Jason");

    await (await person.address()).clear();
    expect(await (await person.address()).isAssigned()).toBeFalsy();
  });

  it("integer", async () => {
    await (await person.age()).setValue(41);
    expect(await (await person.age()).value()).toEqual(41);
    expect(await (await person.age()).toString()).toEqual("41");
  });

  it("integer with default proc value", async () => {
    expect(await (await person.ageWithDefaultViaLambda()).value()).toEqual(25);
    expect(await (await person.ageWithDefaultViaLambda()).toString()).toEqual("25");
  });

  it("decimal", async () => {
    withoutDefaultBigDecimalFormat();
    await (await person.salary()).setValue(10000.07);
    expect(await (await person.salary()).value()).toEqualRuby(10000.07);
    expect(await (await person.salary()).toString()).toEqual("0.1000007e5");
  });

  it("decimal with default proc value", async () => {
    withoutDefaultBigDecimalFormat();
    expect(await (await person.salaryWithDefaultViaLambda()).value()).toEqualRuby(toD(31_740.8));
    expect(await (await person.salaryWithDefaultViaLambda()).toString()).toEqual("0.317408e5");
  });

  it("float", async () => {
    await (await person.height()).setValue(1.85);
    expect(await (await person.height()).value()).toEqual(1.85);
    expect(await (await person.height()).toString()).toEqual("1.85");
  });

  it("float with default proc value", async () => {
    expect(
      await (await Kredis.redis()).get(Kredis.namespacedKey("people:8:heightWithDefaultViaLambda")),
    ).not.toEqual(73.2);
    expect(await (await person.heightWithDefaultViaLambda()).value()).toEqual(73.2);
    expect(await (await person.heightWithDefaultViaLambda()).toString()).toEqual("73.2");
  });

  it("datetime with default proc value", async () => {
    freezeTime();
    await (await person.lastSeenAt()).setValue(Time.now());
    expect(await (await person.lastSeenAt()).value()).toEqualRuby(Time.now());
  });

  it("datetime", async () => {
    expect(await (await person.lastSeenAtWithDefaultViaLambda()).value()).toEqualRuby(
      new Time(2002, 10, 31, 2, 2, 2, "+02:00"),
    );
  });

  it("slot", async () => {
    expect(await (await person.attention()).reserve()).toBeTruthy();
    expect(await (await person.attention()).isAvailable()).toBeFalsy();
    expect(await (await person.attention()).reserve()).toBeFalsy();

    await (await person.attention()).release();
    expect(await (await person.attention()).isAvailable()).toBeTruthy();

    let usedAttention = false;

    await (
      await person.attention()
    ).reserve(() => {
      usedAttention = true;
    });

    expect(usedAttention).toBeTruthy();

    await (await person.attention()).reserve();

    expect((await (await person.attention()).reserve(() => "ran!")) || "did not run").toEqual(
      "did not run",
    );
  });

  it("slots", async () => {
    expect(await (await person.meetings()).reserve()).toBeTruthy();
    expect(await (await person.meetings()).isAvailable()).toBeTruthy();

    expect(await (await person.meetings()).reserve()).toBeTruthy();
    expect(await (await person.meetings()).reserve()).toBeTruthy();
    expect(await (await person.meetings()).isAvailable()).toBeFalsy();
    expect(await (await person.meetings()).reserve()).toBeFalsy();

    await (await person.meetings()).release();
    expect(await (await person.meetings()).isAvailable()).toBeTruthy();

    let usedMeeting = false;

    await (
      await person.meetings()
    ).reserve(() => {
      usedMeeting = true;
    });

    expect(usedMeeting).toBeTruthy();

    await (await person.meetings()).reset();

    await times(3, async () => (await person.meetings()).reserve());
    expect((await (await person.meetings()).reserve(() => "ran!")) || "did not run").toEqual(
      "did not run",
    );
  });

  it("enum", async () => {
    expect(await (await person.morning()).isBright()).toBeTruthy();

    expect(await (await person.morning()).setValue("blue")).toBeTruthy();
    expect(await (await person.morning()).isBlue()).toBeTruthy();

    expect(await (await person.morning()).isBlack()).toBeFalsy();

    const nonsense = "nonsense";
    await (await person.morning()).setValue(nonsense);
    expect(nonsense).toBeTruthy();
    expect(await (await person.morning()).isBlue()).toBeTruthy();

    await (await person.morning()).reset();
    expect(await (await person.morning()).isBright()).toBeTruthy();
  });

  it("enum with default proc value", async () => {
    expect(await (await person.eyeColorWithDefaultViaLambda()).isHazel()).toBeTruthy();
  });

  it("set", async () => {
    await (await person.vacations()).add("paris");
    await (await person.vacations()).add("paris");
    expect(await (await person.vacations()).toA()).toEqual(["paris"]);

    await (await person.vacations()).push("berlin");
    expect((await (await person.vacations()).members()).sort()).toEqual(["paris", "berlin"].sort());

    expect(await (await person.vacations()).isInclude("berlin")).toBeTruthy();
    expect(await (await person.vacations()).size()).toEqual(2);

    await (await person.vacations()).remove("berlin");
    expect(await (await person.vacations()).take()).toEqual("paris");
  });

  it("set with default proc value", async () => {
    expect(await (await person.vacationsWithDefaultViaLambda()).members()).toEqual(["Paris"]);
    expect(
      await (
        await Kredis.redis()
      ).smembers(Kredis.namespacedKey("people:8:vacationsWithDefaultViaLambda")),
    ).toEqual(["Paris"]);
  });

  it("json", async () => {
    await (await person.settings()).setValue({ color: "red", count: 2 });
    expect(await (await person.settings()).value()).toEqual({ color: "red", count: 2 });
  });

  it("json with default proc value", async () => {
    const expected = { height: 73.2, weight: 182.4, eye_color: "ha" };
    expect(await (await person.settingsWithDefaultViaLambda()).value()).toEqual(expected);
    expect(
      await (
        await Kredis.redis()
      ).get(Kredis.namespacedKey("people:8:settingsWithDefaultViaLambda")),
    ).toEqual(JSON.stringify(expected));
  });

  it("counter", async () => {
    await (await person.amount()).increment();
    expect(await (await person.amount()).value()).toEqual(1);
    await (await person.amount()).decrement();
    expect(await (await person.amount()).value()).toEqual(0);
  });

  it("counter with expires_at", async () => {
    await (await person.expiringAmount()).increment();
    await assertChanges(
      async () => (await person.expiringAmount()).value(),
      null,
      { from: 1, to: 0 },
      () => sleep(1.1),
    );
  });

  it("counter with default proc value", async () => {
    await (await person.amountWithDefaultViaLambda()).increment();
    expect(await (await person.amountWithDefaultViaLambda()).value()).toEqual(26);
    await (await person.amountWithDefaultViaLambda()).decrement();
    expect(await (await person.amountWithDefaultViaLambda()).value()).toEqual(25);
  });

  it("hash", async () => {
    await (await person.highScores()).update({ space_invaders: 100, pong: 42 });
    expect(await (await person.highScores()).toH()).toEqualRuby({ space_invaders: 100, pong: 42 });
    expect(await (await person.highScores()).keys()).toEqual(["space_invaders", "pong"]);
    expect(await (await person.highScores()).values()).toEqual([100, 42]);
  });

  it("hash with default proc value", async () => {
    expect(await (await person.highScoresWithDefaultViaLambda()).toH()).toEqualRuby({
      high_score: 28,
    });
  });

  it("boolean", async () => {
    await (await person.onboarded()).setValue(true);
    expect(await (await person.onboarded()).value()).toBeTruthy();

    await (await person.onboarded()).setValue(false);
    expect(await (await person.onboarded()).value()).toBeFalsy();
  });

  it("boolean with default proc value", async () => {
    expect(await (await person.adultWithDefaultViaLambda()).value()).toBeTruthy();
  });

  it("missing id to constrain key", async () => {
    await expect(new MissingIdPerson().anything()).rejects.toThrow(NotImplementedError);

    expect(await (await new MissingIdPerson().nothing()).get()).toBeNull();

    const suddenlyImplementedPerson = Object.assign(new MissingIdPerson(), { id: () => 8 });

    expect(await (await suddenlyImplementedPerson.anything()).get()).toBeNull();
  });

  it("expiring scalars", async () => {
    await (await person.temporaryPassword()).setValue("assigned");
    await assertChanges(
      async () => (await person.temporaryPassword()).value(),
      null,
      { from: "assigned", to: null },
      () => sleep(1.1),
    );
  });

  it("expiring flag", async () => {
    await (await person.temporarySpecial()).mark();
    await assertChanges(
      async () => (await person.temporarySpecial()).isMarked(),
      null,
      { from: true, to: false },
      () => sleep(1.1),
    );
  });

  it("expiring flag with force", async () => {
    expect(await (await person.temporarySpecial()).mark()).toBeTruthy();

    await sleep(0.5);
    expect(await (await person.temporarySpecial()).mark({ force: false })).toBeFalsy();

    await assertChanges(
      async () => (await person.temporarySpecial()).isMarked(),
      null,
      { from: true, to: false },
      () => sleep(0.6),
    );
  });

  it("limiter exceeded", async () => {
    await times(3, () => person.updateBang());
    await expect(person.updateBang()).rejects.toThrow();
  });

  it("expiring limiter", async () => {
    await times(3, () => person.updateBang());
    await sleep(1.1);
    await assertNothingRaised(() => times(3, () => person.updateBang()));
  });
});
