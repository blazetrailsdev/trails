import { afterEach, describe, expect, it } from "vitest";
import { seconds } from "@blazetrails/activesupport";
import { travel, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { fixture, useTestCase } from "../../test-helper.ts";
import { User } from "../../../app/models/user.ts";
import { TRANSFER_LINK_EXPIRY_DURATION } from "../../../app/models/user/transferable.ts";

const david = () => fixture<User>("users", "david");

describe("User::TransferableTest", () => {
  useTestCase();
  afterEach(() => travelBack());

  it("a transfer id finds its user", async () => {
    expect((await User.findByTransferId((await david()).transferId()))?.id).toEqual(
      (await david()).id,
    );
  });

  it("a transfer id expires", async () => {
    const transferId = (await david()).transferId();

    travel(TRANSFER_LINK_EXPIRY_DURATION.plus(seconds(1)));

    expect(await User.findByTransferId(transferId)).toBeNull();
  });

  it("a transfer id made before a password change stops working", async () => {
    const transferId = (await david()).transferId();

    await (await david()).updateBang({ password: "a new secret123456" });

    expect(await User.findByTransferId(transferId)).toBeNull();
    expect((await User.findByTransferId((await david()).transferId()))?.id).toEqual(
      (await david()).id,
    );
  });

  it("other changes keep a transfer id working", async () => {
    const transferId = (await david()).transferId();

    await (await david()).updateBang({ name: "Dave", email_address: "dave@37signals.com" });

    expect((await User.findByTransferId(transferId))?.id).toEqual((await david()).id);
  });

  it("a transfer id finds only users in scope", async () => {
    const transferId = (await david()).transferId();

    await (await david()).deactivate();

    expect(await User.active().findByTransferId(transferId)).toBeNull();
  });
});
