import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import type { Relation } from "@blazetrails/activerecord";
import { CelebrityFamily } from "../../dummy-app/app/models.js";

async function newFamily(attributes: Record<string, unknown>): Promise<CelebrityFamily> {
  await CelebrityFamily.loadSchema();
  return new CelebrityFamily(attributes);
}

describe("CelebrityFamily", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#joins", () => {
    it("works on an STI model", async () => {
      await CelebrityFamily.createBang();
      const result = await (CelebrityFamily.joins(":versions") as Relation<CelebrityFamily>)
        .select("families.id, max(versions.event) as event")
        .group("families.id")
        .first();
      expect((result as unknown as { event: string }).event).toBe("create");
    });
  });

  describe("#create", () => {
    it("creates version with item_subtype == class.name, not base_class", async () => {
      const carter = await CelebrityFamily.create({
        name: "Carter",
        path_to_stardom: "Mexican radio",
      });
      const v = (await carter.versions.last())!;
      expect(v.get("event")).toBe("create");
      expect(v.get("item_subtype")).toBe("Family::CelebrityFamily");
    });
  });

  describe("#reify", () => {
    describe("with belongs_to", () => {
      it("uses the correct item_subtype", async () => {
        const parent = await newFamily({ name: "Jermaine Jackson" });
        parent.path_to_stardom = "Emulating Motown greats such as the Temptations and The Supremes";
        const child1 = parent.children.build({ name: "Jaimy Jermaine Jackson" });
        parent.children.build({ name: "Autumn Joy Jackson" });
        await parent.saveBang();
        await parent.updateBang({
          name: "Hazel Gordy",
          childrenAttributes: { id: child1.id, name: "Jay Jackson" },
        });
        expect(await parent.versions.count()).toBe(2);
        for (const parentVersion of await parent.versions) {
          expect(parentVersion.item_type).toBe("Family::Family");
          expect(parentVersion.item_subtype).toBe("Family::CelebrityFamily");
        }
        expect(await (await parent.versions[1])!.reify()).toBeInstanceOf(CelebrityFamily);
      });
    });

    describe("with has_many", () => {
      it("uses the correct item_type in queries", async () => {
        const parent = await newFamily({ name: "Gomez Addams" });
        parent.path_to_stardom =
          "Buy a Victorian house next to a sprawling graveyard, and just become super aloof.";
        parent.children.build({ name: "Wednesday" });
        await parent.saveBang();
        parent.name = "Morticia Addams";
        parent.children.build({ name: "Pugsley" });
        await parent.saveBang();
        expect(await parent.versions.count()).toBe(2);
        for (const parentVersion of await parent.versions) {
          expect(parentVersion.item_type).toBe("Family::Family");
          expect(parentVersion.item_subtype).toBe("Family::CelebrityFamily");
        }
      });
    });

    describe("with has_many through", () => {
      it("uses the correct item_type in queries", async () => {
        const parent = await newFamily({ name: "Grandad" });
        parent.path_to_stardom =
          "Took a suitcase and started running a market trading company out of it, while " +
          "proclaiming, 'This time next year, we'll be millionaires!'";
        parent.grandsons.build({ name: "Del Boy" });
        await parent.saveBang();
        parent.name = "Del";
        parent.grandsons.build({ name: "Rodney" });
        await parent.saveBang();
        expect(await parent.versions.count()).toBe(2);
        for (const parentVersion of await parent.versions) {
          expect(parentVersion.item_type).toBe("Family::Family");
          expect(parentVersion.item_subtype).toBe("Family::CelebrityFamily");
        }
      });
    });

    describe("with has_one", () => {
      it("uses the correct item_type in queries", async () => {
        const parent = await newFamily({ name: "Minnie Marx" });
        parent.path_to_stardom =
          "Gain a relentless dedication to the stage by having a mother who performs as a " +
          "yodeling harpist, and then bring up 5 boys who have a true zest for comedy.";
        await parent.buildMentee({ name: "Abraham Schönberg" });
        await parent.saveBang();
        await parent.update({
          name: "Samuel Marx",
          menteeAttributes: { id: (await parent.mentee)!.id, name: "Al Shean" },
        });
        expect(await parent.versions.count()).toBe(2);
        for (const parentVersion of await parent.versions) {
          expect(parentVersion.item_type).toBe("Family::Family");
          expect(parentVersion.item_subtype).toBe("Family::CelebrityFamily");
        }
      });
    });
  });

  describe("#update", () => {
    it("creates version with item_subtype == class.name, not base_class", async () => {
      const carter = await CelebrityFamily.create({
        name: "Carter",
        path_to_stardom: "Mexican radio",
      });
      await carter.update({ path_to_stardom: "Johnny" });
      const v = (await carter.versions.last())!;
      expect(v.get("event")).toBe("update");
      expect(v.get("item_type")).toBe("Family::Family");
      expect(v.get("item_subtype")).toBe("Family::CelebrityFamily");
    });
  });
});
