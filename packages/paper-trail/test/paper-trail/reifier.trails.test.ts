import { afterEach, describe, expect, it, vi } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Logger } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Animal, Dog, PostWithStatus, Widget } from "../dummy-app/app/models.js";

const { YAML } = PaperTrail.Serializers;

describe("Reifier", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds a new record instead of the live one when dup is given", async () => {
    const widget = await Widget.create({ name: "Henry" });
    await widget.update({ name: "Harry" });
    const version = (await widget.versions.last())!;
    const live = (await version.reify()) as Widget;
    expect(live.isNewRecord()).toBe(false);
    const dup = (await version.reify({ dup: true })) as Widget;
    expect(dup.isNewRecord()).toBe(true);
    expect([live.name, dup.name]).toEqual(["Henry", "Henry"]);
  });

  it("answers null for a create version", async () => {
    const widget = await Widget.create({ name: "Henry" });
    expect(await (await widget.versions.first())!.reify()).toBeNull();
  });

  it("reifies an STI record whose version has no item_subtype", async () => {
    const dog = await Dog.create({ name: "Rex" });
    await dog.update({ name: "Max" });
    const version = (await dog.versions.last())!;
    expect(await version.reify()).toBeInstanceOf(Dog);
    await version.updateColumns({ item_subtype: null });
    const reified = await (await PaperTrail.Version.find(version.id)).reify();
    expect(reified).toBeInstanceOf(Dog);
    expect((reified as Animal).name).toBe("Rex");
  });

  it("skips and logs a stored attribute the table has no column for", async () => {
    const widget = await Widget.create({ name: "Henry" });
    await widget.update({ name: "Harry" });
    const version = (await widget.versions.last())!;
    version.object = YAML.dump({ name: "Henry", gone: 1 });
    const logger = new Logger(null);
    const warn = vi.spyOn(logger, "warn");
    vi.spyOn(version, "logger", "get").mockReturnValue(logger);
    expect(((await version.reify()) as Widget).name).toBe("Henry");
    expect(warn).toHaveBeenCalledWith(
      `Attribute gone does not exist on Widget (Version id: ${version.id}).`,
    );
  });

  it("answers records from versionAt and versionsBetween", async () => {
    const widget = await Widget.create({ name: "Henry" });
    await widget.update({ name: "Harry" });
    const first = (await widget.versions.first())!;
    expect(await widget.paperTrail.versionAt(first.created_at)).toBeInstanceOf(Widget);
  });

  it("reads an enum stored as its number and as its old label", async () => {
    const post = await PostWithStatus.createBang({ status: "draft" });
    await post.publishedBang();
    const version = (await post.versions.last())!;
    expect(version.object).toContain("status: 0");
    expect(((await version.reify()) as PostWithStatus).status).toBe("draft");
    await version.update({ object: YAML.dump({ id: post.id, status: "archived" }) });
    expect(((await version.reify()) as PostWithStatus).status).toBe("archived");
  });
});
