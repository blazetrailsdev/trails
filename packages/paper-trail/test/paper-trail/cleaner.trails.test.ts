import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { useZone } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { PaperTrail } from "@blazetrails/paper-trail";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Widget } from "../dummy-app/app/models.js";

describe("Cleaner", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  async function widgetWithVersionsAt(...times: Time[]): Promise<Widget> {
    const widget = await Widget.create({ name: "0" });
    for (const [i] of times.slice(1).entries()) await widget.update({ name: `${i + 1}` });
    const versions = await widget.versions.toArray();
    for (const [i, at] of times.entries()) await versions[i].updateColumns({ created_at: at });
    return widget;
  }

  it("groups versions by the day in the application's time zone", async () => {
    const times = [Time.utc(2026, 1, 1, 14, 30), Time.utc(2026, 1, 1, 15, 30)];
    const widget = await widgetWithVersionsAt(...times);
    await useZone("Tokyo", () => PaperTrail.cleanVersionsBang());
    expect(await widget.versions.count()).toBe(2);
    await useZone("UTC", () => PaperTrail.cleanVersionsBang());
    expect(await widget.versions.count()).toBe(1);
  });

  it("raises for a negative keeping and deletes nothing", async () => {
    const widget = await widgetWithVersionsAt(Time.utc(2026, 1, 1), Time.utc(2026, 1, 1, 1));
    await expect(PaperTrail.cleanVersionsBang({ keeping: -1 })).rejects.toThrow(
      new ArgumentError("negative array size"),
    );
    expect(await widget.versions.count()).toBe(2);
  });
});
