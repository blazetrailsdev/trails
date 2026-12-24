import { describe, expect, it } from "vitest";
import type { TestCase as ConnectionTestCase } from "@blazetrails/actioncable/connection/test-case";
import { ChatConnectionTestCase, fixture, useTestCase } from "../../test-helper.ts";
import { Connection } from "../../../app/channels/application-cable/connection.ts";
import type { Session } from "../../../app/models/session.ts";
import type { User } from "../../../app/models/user.ts";

const sessions = (label: string) => fixture<Session>("sessions", label);
const users = (label: string) => fixture<User>("users", label);

class ConnectionTest extends ChatConnectionTestCase {
  static {
    (this as unknown as typeof ConnectionTestCase).tests(Connection);
  }
}
type T = ConnectionTest & ConnectionTestCase;
type SignedCookies = { signed: { set(key: string, value: unknown): unknown } };

describe("ApplicationCable::ConnectionTest", () => {
  const tc = useTestCase(ConnectionTest);
  const t = () => tc() as T;
  const signedCookies = () => (t().cookies() as unknown as SignedCookies).signed;

  it("connects with valid user_id cookie", async () => {
    signedCookies().set("session_token", (await sessions("david_safari")).token);

    await t().connect();

    expect((t().connection as unknown as Connection).currentUser!.id).toBe(
      (await users("david")).id,
    );
  });

  it("rejects connection with missing user_id cookie", async () => {
    await t().assertRejectConnection(() => t().connect());
  });

  it("rejects connection with invalid user_id cookie", async () => {
    signedCookies().set("session_token", -1);

    await t().assertRejectConnection(() => t().connect());
  });

  // PERMANENT-SKIP: needs the Rails 8.2 connection-test socket; trails targets Rails 8.1.4.1.
  it.skip("closes once its session has ended without it hearing", () => {});

  // PERMANENT-SKIP: needs the Rails 8.2 connection-test socket; trails targets Rails 8.1.4.1.
  it.skip("keeps checking its session while open", () => {});

  // PERMANENT-SKIP: needs the Rails 8.2 connection-test socket; trails targets Rails 8.1.4.1.
  it.skip("checks its session at most once a minute", () => {});

  // PERMANENT-SKIP: needs the Rails 8.2 connection-test socket; trails targets Rails 8.1.4.1.
  it.skip("a rejected connection's heartbeat doesn't fail", () => {});
});
