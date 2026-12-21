import { describe, it, expect } from "vitest";
import { Thread } from "@blazetrails/ruby-compat/thread";
import * as Suppressor from "../../lib/suppressor.js";
import { fixtures } from "../support/use-fixtures.js";
import { Notification } from "../models/notification.js";
import { User } from "../models/user.js";

fixtures([]);

describe("Suppressor.registry", () => {
  it("returns the suppression registry", () => {
    const registry = Suppressor.registry();
    expect(registry).toBeDefined();
    expect(typeof registry).toBe("object");
  });

  it("registry reflects active suppression by class name", async () => {
    expect(Suppressor.registry().Notification).toBeFalsy();

    await Notification.suppress(async () => {
      expect(Suppressor.registry().Notification).toBeTruthy();
    });

    expect(Suppressor.registry().Notification).toBeFalsy();
  });

  it("returns the same object on consecutive calls in the same scope", () => {
    expect(Suppressor.registry()).toBe(Suppressor.registry());
  });

  it("a held reference inside the scope observes the active suppression", async () => {
    await User.suppress(async () => {
      const reg = Suppressor.registry();
      expect(reg.User).toBe(true);
    });
    expect(Suppressor.registry().User).toBeFalsy();
  });

  it("isolates registry state across concurrent suppress blocks", async () => {
    expect(Suppressor.registry().Notification).toBeFalsy();
    expect(Suppressor.registry().User).toBeFalsy();

    await Promise.all([
      new Thread(async () =>
        Notification.suppress(async () => {
          await Promise.resolve();
          expect(Suppressor.registry().Notification).toBe(true);
          expect(Suppressor.registry().User).toBeFalsy();
        }),
      ).value(),
      new Thread(async () =>
        User.suppress(async () => {
          await Promise.resolve();
          expect(Suppressor.registry().User).toBe(true);
          expect(Suppressor.registry().Notification).toBeFalsy();
        }),
      ).value(),
    ]);

    expect(Suppressor.registry().Notification).toBeFalsy();
    expect(Suppressor.registry().User).toBeFalsy();
  });

  it("registry stays truthy across nested suppress blocks", async () => {
    await Notification.suppress(async () => {
      expect(Suppressor.registry().Notification).toBeTruthy();
      await Notification.suppress(async () => {
        expect(Suppressor.registry().Notification).toBeTruthy();
      });
      expect(Suppressor.registry().Notification).toBeTruthy();
    });
    expect(Suppressor.registry().Notification).toBeFalsy();
  });

  it("sibling async blocks each read their own registry until they settle", async () => {
    const release: (() => void)[] = [];
    const gate = () => new Promise<void>((resolve) => release.push(resolve));
    const seen: unknown[][] = [[], []];

    const first = Notification.suppress(async () => {
      await gate();
      seen[0].push(Suppressor.registry().Notification, Suppressor.registry().User);
    });
    const second = User.suppress(async () => {
      seen[1].push(Suppressor.registry().User);
      await gate();
      seen[1].push(Suppressor.registry().Notification, Suppressor.registry().User);
    });

    release[0]();
    await first;
    release[1]();
    await Promise.all([first, second]);

    expect(seen).toEqual([
      [true, undefined],
      [true, undefined, true],
    ]);
    expect(Suppressor.registry().Notification).toBeFalsy();
    expect(Suppressor.registry().User).toBeFalsy();
  });
});
