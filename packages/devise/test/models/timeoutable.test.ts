import "../test-helper.js";
import { describe, expect, it } from "vitest";
import { hours, minutes, seconds } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createAdmin, newUser, swap } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";

describe("TimeoutableTest", () => {
  useDeviseSchema();

  it("should be expired", () => {
    expect(newUser().isTimedout(minutes(31).ago())).toBeTruthy();
  });

  it("should not be expired", () => {
    expect(newUser().isTimedout(minutes(29).ago())).toBeFalsy();
  });

  it("should not be expired when params is nil", () => {
    expect(newUser().isTimedout(null)).toBeFalsy();
  });

  it("should use timeout_in method", () => {
    const user = newUser();
    Object.defineProperty(user, "timeoutIn", { get: () => minutes(10) });

    expect(user.isTimedout(minutes(12).ago())).toBeTruthy();
    expect(user.isTimedout(minutes(8).ago())).toBeFalsy();
  });

  it("should not be expired when timeout_in method returns nil", () => {
    const user = newUser();
    Object.defineProperty(user, "timeoutIn", { get: () => null });
    expect(user.isTimedout(hours(10).ago())).toBeFalsy();
  });

  it("fallback to Devise config option", async () => {
    await swap(Devise, { timeoutIn: minutes(1) }, () => {
      const user = newUser();
      expect(user.isTimedout(minutes(2).ago())).toBeTruthy();
      expect(user.isTimedout(seconds(30).ago())).toBeFalsy();

      Devise.timeoutIn = minutes(5);
      expect(user.isTimedout(minutes(2).ago())).toBeFalsy();
      expect(user.isTimedout(minutes(6).ago())).toBeTruthy();
    });
  });

  it("required_fields should contain the fields that Devise uses", () => {
    expect(Devise.Models!.Timeoutable!.requiredFields(User)).toEqual([]);
  });

  it("should not raise error if remember_created_at is not empty and rememberable is disabled", async () => {
    const user = await createAdmin({ remember_created_at: Time.current() });
    expect(user.isTimedout(minutes(31).ago())).toBeTruthy();
  });
});
