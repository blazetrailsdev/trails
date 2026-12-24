import "./helper.js";
import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Client } from "../lib/client.js";
import { Deadline } from "../lib/deadline.js";
import { DeadlineExceededError } from "../lib/dalli.js";

describe("Dalli::Deadline", () => {
  it("counts down the time left", () => {
    const deadline = new Deadline(10);

    expect(deadline.remaining()).toBeGreaterThan(9);
    expect(deadline.remaining()).toBeLessThanOrEqual(10);
  });

  it("clamps to the time left when that is shorter", () => {
    const deadline = new Deadline(0.5);

    expect(deadline.clamp(0.1)).toBeCloseTo(0.1);
    expect(deadline.clamp(5)).toBeLessThanOrEqual(0.5);
  });

  it("raises once the deadline has passed", () => {
    const deadline = new Deadline(0);

    expect(() => deadline.clamp(1)).toThrow(DeadlineExceededError);
  });

  it("takes minimum and error", () => {
    const deadline = new Deadline(0.5);

    expect(() => deadline.clamp(1, { minimum: 1, error: ArgumentError })).toThrow(ArgumentError);
  });

  it("rejects anything but a finite number of seconds", () => {
    for (const seconds of [null, "1", NaN, Infinity]) {
      expect(() => new Deadline(seconds)).toThrow(ArgumentError);
    }
  });
});

describe("Dalli::Client#with_deadline", () => {
  const client = new Client("127.0.0.1:1");

  function currentDeadline(client: Client): Deadline | null {
    const deadlines = Fiber.get<Map<Fiber, Deadline>>(client["_deadlineKey"]);
    return deadlines?.get(Fiber.current()) ?? null;
  }

  it("yields the client, returns the block's value and clears the deadline afterwards", async () => {
    expect(
      await client.withDeadline(1, (c) => {
        expect(c).toBe(client);
        return "done";
      }),
    ).toBe("done");
    expect(currentDeadline(client)).toBeNull();
  });

  it("sets no deadline for Float::INFINITY, keeping an outer one", async () => {
    expect(
      await client.withDeadline(Infinity, (c) => {
        expect(c).toBe(client);
        expect(currentDeadline(client)).toBeNull();
        return "done";
      }),
    ).toBe("done");

    await client.withDeadline(1, async () => {
      const outer = currentDeadline(client);

      await client.withDeadline(Infinity, () => {
        expect(currentDeadline(client)).toBe(outer);
      });
    });
  });

  it("clears the deadline when the block raises", async () => {
    await expect(
      client.withDeadline(1, () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow(Error);
    expect(currentDeadline(client)).toBeNull();
  });

  it("keeps the earlier deadline when nested", async () => {
    await client.withDeadline(0.5, async () => {
      const outer = currentDeadline(client)!;

      await client.withDeadline(10, () => {
        expect(currentDeadline(client)).toBe(outer);
      });
      await client.withDeadline(0.1, () => {
        expect(currentDeadline(client)!.expiresAt).toBeLessThan(outer.expiresAt);
      });

      expect(currentDeadline(client)).toBe(outer);
    });
  });

  it("leaves an outer deadline alone when given an invalid one", async () => {
    await client.withDeadline(1, async () => {
      const outer = currentDeadline(client);

      await expect(
        client.withDeadline(null, () => {
          expect.unreachable();
        }),
      ).rejects.toThrow(ArgumentError);
      expect(currentDeadline(client)).toBe(outer);
    });
  });

  it("applies only to the calling thread or fiber and to other clients not at all", async () => {
    const other = new Client("127.0.0.1:1");

    await client.withDeadline(1, async () => {
      expect(currentDeadline(client)).not.toBeNull();
      expect(currentDeadline(other)).toBeNull();
      expect(await new Thread(() => currentDeadline(client)).value()).toBeNull();
      expect(await new Fiber(() => currentDeadline(client)).resume()).toBeNull();
    });
  });
});
