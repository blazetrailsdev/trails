import { WebPush, type Request, type VapidKey } from "@blazetrails/web-push";
import { describe, expectTypeOf, it } from "vitest";

describe("WebPush", () => {
  it("generates a key", () => {
    const key = WebPush.generateKey();
    expectTypeOf(key).toEqualTypeOf<VapidKey>();
    expectTypeOf(key.publicKey).toEqualTypeOf<string>();
    expectTypeOf(key.privateKey).toEqualTypeOf<string>();
  });

  it("sends a payload", () => {
    expectTypeOf(
      WebPush.payloadSend({
        message: "hello",
        endpoint: "https://push.example.com/1",
        p256dh: "key",
        auth: "auth",
        vapid: { subject: "mailto:a@example.com", publicKey: "a", privateKey: "b" },
        ttl: 60,
      }),
    ).toEqualTypeOf<ReturnType<Request["perform"]>>();
    // @ts-expect-error Ruby raises ArgumentError: missing keyword: :endpoint
    WebPush.payloadSend({ message: "hello" });
  });
});
