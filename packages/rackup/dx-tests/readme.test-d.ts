import { Handler, Server, type ServerOptions } from "@blazetrails/rackup";
import { describe, expectTypeOf, it } from "vitest";

describe("Server", () => {
  it("takes its options", async () => {
    const server = await Server.new({ Port: 9292, environment: "none" });
    expectTypeOf(server).toExtend<Server<ServerOptions>>();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of String into Hash
    Server.new("9292");
  });
});

describe("Handler", () => {
  it("answers a handler by name", () => {
    expectTypeOf(Handler.get("puma")).not.toBeAny();
  });
});
