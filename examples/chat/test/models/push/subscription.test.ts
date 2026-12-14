import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Time } from "@blazetrails/date";
import { Resolv } from "@blazetrails/ruby-compat";
import { WebPush } from "@blazetrails/web-push";
import {
  WEB_PUSH_PUBLIC_TEST_IP,
  fixture,
  stubDnsFailure,
  stubDnsResolution,
  stubWebPushDnsResolution,
  useTestCase,
} from "../../test-helper.ts";
import type { Membership } from "../../../app/models/membership.ts";
import { Subscription } from "../../../app/models/push/subscription.ts";
import type { User } from "../../../app/models/user.ts";

const buildSubscription = async ({ endpoint }: { endpoint: string }) =>
  new Subscription({
    user: await fixture<User>("users", "david"),
    endpoint,
    p256dh_key: "test_key",
    auth_key: "test_auth",
  });

describe("Push::SubscriptionTest", () => {
  useTestCase();
  beforeEach(() => stubWebPushDnsResolution());
  afterEach(() => vi.restoreAllMocks());

  it("valid subscription with permitted endpoint", async () => {
    expect(
      await (
        await buildSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/abc123" })
      ).isValid(),
    ).toBeTruthy();
  });

  it("rejects endpoint with non-https scheme", async () => {
    const subscription = await buildSubscription({
      endpoint: "http://fcm.googleapis.com/fcm/send/abc123",
    });

    expect(await subscription.isValid()).toBeFalsy();
    expect(subscription.errors.get("endpoint")).toContain("must use HTTPS");
  });

  it("rejects endpoint with non-permitted host", async () => {
    const subscription = await buildSubscription({
      endpoint: "https://attacker.example.com/webhook",
    });

    expect(await subscription.isValid()).toBeFalsy();
    expect(subscription.errors.get("endpoint")).toContain("is not a permitted push service");
  });

  it("rejects endpoint whose host only suffix-matches a permitted host", async () => {
    const subscription = await buildSubscription({
      endpoint: "https://evilfcm.googleapis.com.attacker.example/webhook",
    });

    expect(await subscription.isValid()).toBeFalsy();
    expect(subscription.errors.get("endpoint")).toContain("is not a permitted push service");
  });

  it("rejects blank endpoint", async () => {
    const subscription = await buildSubscription({ endpoint: "" });

    expect(await subscription.isValid()).toBeFalsy();
    expect(subscription.errors.get("endpoint")).toContain("can't be blank");
  });

  it("rejects endpoint on a non-default port", async () => {
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com:8443/fcm/send/abc123",
    });

    expect(await subscription.isValid()).toBeFalsy();
    expect(subscription.errors.get("endpoint")).toContain("must use the default HTTPS port");
  });

  for (const [name, ip] of [
    ["rejects endpoint that resolves to private IP", "192.168.1.1"],
    ["rejects endpoint that resolves to loopback IP", "127.0.0.1"],
    ["rejects endpoint that resolves to link-local IP (AWS IMDS)", "169.254.169.254"],
  ] as const) {
    it(name, async () => {
      stubDnsResolution(ip);
      const subscription = await buildSubscription({
        endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
      });

      expect(await subscription.isValid()).toBe(false);
      expect(subscription.errors.get("endpoint")).toContain(
        "resolves to a private or invalid IP address",
      );
    });
  }

  it("rejects endpoint that resolves to private IP", async () => {
    stubDnsResolution("192.168.1.1");
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    });

    expect(await subscription.isValid()).toBeFalsy();
    expect(subscription.errors.get("endpoint")).toContain(
      "resolves to a private or invalid IP address",
    );
  });

  it("rejects endpoint that resolves to loopback IP", async () => {
    stubDnsResolution("127.0.0.1");
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    });

    expect(await subscription.isValid()).toBeFalsy();
    expect(subscription.errors.get("endpoint")).toContain(
      "resolves to a private or invalid IP address",
    );
  });

  it("rejects endpoint that resolves to link-local IP (AWS IMDS)", async () => {
    stubDnsResolution("169.254.169.254");
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    });

    expect(await subscription.isValid()).toBeFalsy();
    expect(subscription.errors.get("endpoint")).toContain(
      "resolves to a private or invalid IP address",
    );
  });

  it("rejects endpoint whose host resolves to nothing without raising", async () => {
    stubDnsFailure();
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    });

    expect(await subscription.resolvedEndpointIp()).toBeNull();
    expect(await subscription.isValid()).toBeFalsy();
    expect(subscription.errors.get("endpoint")).toContain(
      "resolves to a private or invalid IP address",
    );
  });

  it("resolved_endpoint_ip returns the pinned public IP", async () => {
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    });

    expect(await subscription.resolvedEndpointIp()).toBe(WEB_PUSH_PUBLIC_TEST_IP);
  });

  it("endpoint resolution is deferred from the enqueue path to the delivery worker", async () => {
    let lookups = 0;
    vi.spyOn(Resolv, "getaddresses").mockImplementation(async () => {
      lookups += 1;
      return [WEB_PUSH_PUBLIC_TEST_IP];
    });

    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    });
    const notification = await subscription.notification({ title: "t", body: "b", path: "/" });
    expect(
      lookups,
      "building the notification must not resolve DNS on the serial enqueue path",
    ).toBe(0);

    vi.spyOn(WebPush, "payloadSend").mockResolvedValue(undefined as never);
    await notification.deliver();
    expect(lookups, "delivery must resolve and pin the endpoint IP on the worker").toBeGreaterThan(
      0,
    );
  });

  it("delivery is skipped when the endpoint no longer resolves to a public IP", async () => {
    stubDnsResolution("10.0.0.5");
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    });

    expect(await subscription.resolvedEndpointIp()).toBeNull();
    const payloadSend = vi.spyOn(WebPush, "payloadSend");
    await (await subscription.notification({ title: "t", body: "b", path: "/" })).deliver();
    expect(payloadSend).not.toHaveBeenCalled();
  });

  it("delivery is skipped for a non-permitted host even when it resolves publicly", async () => {
    const subscription = await buildSubscription({
      endpoint: "https://attacker.example.com/collect",
    });

    expect(await subscription.resolvedEndpointIp()).toBeNull();
    const payloadSend = vi.spyOn(WebPush, "payloadSend");
    await (await subscription.notification({ title: "t", body: "b", path: "/" })).deliver();
    expect(payloadSend).not.toHaveBeenCalled();
  });

  it("delivery is skipped for a permitted host on a non-default port", async () => {
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com:22/fcm/send/abc123",
    });

    expect(await subscription.resolvedEndpointIp()).toBeNull();
    const payloadSend = vi.spyOn(WebPush, "payloadSend");
    await (await subscription.notification({ title: "t", body: "b", path: "/" })).deliver();
    expect(payloadSend).not.toHaveBeenCalled();
  });

  it("the badge defaults to the subscriber's unread room count", async () => {
    await (
      await fixture<Membership>("memberships", "david_pets")
    ).updateBang({ unread_at: Time.current() });
    await (
      await fixture<Membership>("memberships", "david_hq")
    ).updateBang({ unread_at: Time.current() });
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    });

    const payloadSend = vi.spyOn(WebPush, "payloadSend").mockResolvedValue(undefined as never);
    await (await subscription.notification({ title: "t", body: "b", path: "/" })).deliver();
    expect(payloadSend).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: expect.toSatisfy(
          (message: string) => JSON.parse(message).options.data.badge === 2,
        ),
      }),
    );
  });

  it("delivery sends with the pinned endpoint_ip", async () => {
    const subscription = await buildSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    });

    const payloadSend = vi.spyOn(WebPush, "payloadSend").mockResolvedValue(undefined as never);
    await (await subscription.notification({ title: "t", body: "b", path: "/" })).deliver();
    expect(payloadSend).toHaveBeenCalledWith(
      expect.objectContaining({ endpointIp: WEB_PUSH_PUBLIC_TEST_IP }),
    );
  });

  it("accepts all permitted push service domains", async () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/token123",
      "https://jmt17.google.com/fcm/send/token123",
      "https://updates.push.services.mozilla.com/wpush/v2/token123",
      "https://web.push.apple.com/QaBC123",
      "https://wns2-db5p.notify.windows.com/w/?token=abc123",
    ]) {
      const subscription = await buildSubscription({ endpoint });
      expect(
        await subscription.isValid(),
        `Expected ${endpoint} to be valid, got: ${subscription.errors.fullMessages}`,
      ).toBeTruthy();
    }
  });
});
