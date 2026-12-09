import { beforeEach, describe, it } from "vitest";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import { Ban } from "../../../app/models/ban.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

describe("BlockBannedRequestsTest", () => {
  const t = useIntegrationTest();
  let room: Room;

  beforeEach(async () => {
    await t().signIn("david");
    room = await rooms("watercooler");

    await Ban.createBang({ user: await users("kevin"), ip_address: "203.0.113.1" });
  });

  it("POST requests from banned IPs are blocked with 429", async () => {
    await t().post(t().roomMessagesUrl(room), {
      params: { message: { body: "Test", client_message_id: "test-123" } },
      headers: { REMOTE_ADDR: "203.0.113.1" },
    });

    t().assertResponse(":too_many_requests");
  });

  it("POST requests from non-banned IPs are allowed", async () => {
    await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
      params: { message: { body: "Test", client_message_id: "test-123" } },
      headers: { REMOTE_ADDR: "203.0.113.99" },
    });

    t().assertResponse(":success");
  });

  it("GET requests from banned IPs are allowed", async () => {
    await t().get(t().roomMessagesUrl(room), { headers: { REMOTE_ADDR: "203.0.113.1" } });

    t().assertResponse(":success");
  });
});
