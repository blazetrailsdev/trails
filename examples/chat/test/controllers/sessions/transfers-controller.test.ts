import { afterEach, describe, expect, it, vi } from "vitest";
import { assertNoDifference } from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import { Session } from "../../../app/models/session.ts";
import { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);

describe("Sessions::TransfersControllerTest", () => {
  const t = useIntegrationTest();
  const body = () => t().response.body;
  const sessionToken = async () =>
    await (
      t().parsedCookies() as unknown as { signed: { get(k: string): Promise<unknown> } }
    ).signed.get("session_token");

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("show renders when not signed in", async () => {
    await t().get(t().sessionTransferUrl("some-token"));

    t().assertResponse(":success");
    t().assertSelect("form[data-controller='auto-submit']", { count: 1 });
    t().assertSelect("input[name='_method'][value='put']", { count: 1 });
    expect(body().match(/<form\b/g)?.length ?? 0).toEqual(body().split("</form>").length - 1);
    expect(body()).toMatch(
      /<form\b[^>]*data-controller="auto-submit"[^>]*>(?:\s*<input\b[^>]*>)*\s*<\/form>/,
    );
  });

  it("update establishes a session when the code is valid", async () => {
    const user = await users("david");

    await t().put(t().sessionTransferUrl(user.transferId()));

    t().assertRedirectedTo(t().rootUrl());
    expect(await sessionToken()).toBeTruthy();
  });

  it("update rejects a link made before the password changed", async () => {
    const user = await users("david");
    const transferId = user.transferId();
    await user.updateBang({ password: "a new secret123456" });

    await t().put(t().sessionTransferUrl(transferId));

    t().assertResponse(":bad_request");
    expect(await sessionToken()).toBeUndefined();
  });

  it("update is refused when the password changes after the link was checked", async () => {
    const user = await users("david");
    const transferId = user.transferId();
    const stale = (await User.find(user.id)) as User;
    await ((await User.find(user.id)) as User).updateBang({ password: "a new secret123456" });
    vi.spyOn(User, "findByTransferId").mockImplementation(async (id: string) => {
      if (id !== transferId) throw new Error(`unexpected User.findByTransferId(${id})`);
      return stale;
    });

    await assertNoDifference(
      async () => (await Session.count()) as number,
      async () => {
        await t().put(t().sessionTransferUrl(transferId));
      },
    );

    t().assertResponse(":bad_request");
    expect(await sessionToken()).toBeUndefined();
  });
});
