import "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";
import { UserWithValidations } from "../trails-app/app/active-record/user-with-validations.js";

describe("TrackableTest", () => {
  useDeviseSchema();

  it("required_fields should contain the fields that Devise uses", () => {
    expect(Devise.Models!.Trackable!.requiredFields(User)).toEqual([
      "current_sign_in_at",
      "current_sign_in_ip",
      "last_sign_in_at",
      "last_sign_in_ip",
      "sign_in_count",
    ]);
  });

  it("update_tracked_fields should only set attributes but not save the record", async () => {
    const user = await createUser();
    const request = { remoteIp: "127.0.0.1" };

    expect(user.current_sign_in_ip).toBeNull();
    expect(user.last_sign_in_ip).toBeNull();
    expect(user.current_sign_in_at).toBeNull();
    expect(user.last_sign_in_at).toBeNull();
    expect(user.sign_in_count).toEqual(0);

    user.updateTrackedFields(request);

    expect(user.current_sign_in_ip).toEqual("127.0.0.1");
    expect(user.last_sign_in_ip).toEqual("127.0.0.1");
    expect(user.current_sign_in_at).not.toBeNull();
    expect(user.last_sign_in_at).not.toBeNull();
    expect(user.sign_in_count).toEqual(1);

    await user.reload();

    expect(user.current_sign_in_ip).toBeNull();
    expect(user.last_sign_in_ip).toBeNull();
    expect(user.current_sign_in_at).toBeNull();
    expect(user.last_sign_in_at).toBeNull();
    expect(user.sign_in_count).toEqual(0);
  });

  it("update_tracked_fields! should not persist invalid records", async () => {
    const user = new UserWithValidations();
    const request = { remoteIp: "127.0.0.1" };

    expect(await user.updateTrackedFieldsBang(request)).toBeFalsy();
    expect(user.isPersisted()).toBeFalsy();
  });

  it("update_tracked_fields! should not run model validations", async () => {
    const user = new User();
    const request = { remoteIp: "127.0.0.1" };

    const callback = vi.spyOn(user, "afterValidationCallback");

    expect(await user.updateTrackedFieldsBang(request)).toBeFalsy();
    expect(callback).not.toHaveBeenCalled();
  });

  it("extract_ip_from should be overridable", () => {
    class UserWithOverride extends User {
      override extractIpFrom(_request: unknown): string {
        return "127.0.0.2";
      }
    }

    const request = { remoteIp: "127.0.0.1" };
    const user = new UserWithOverride();

    user.updateTrackedFields(request);

    expect(user.current_sign_in_ip).toEqual("127.0.0.2");
    expect(user.last_sign_in_ip).toEqual("127.0.0.2");
  });
});
