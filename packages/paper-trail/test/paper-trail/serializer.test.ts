import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Base as EventsBase } from "../../lib/events/base.js";
import { Customer } from "../dummy-app/app/models.js";
import { CustomJsonSerializer } from "../support/custom-json-serializer.js";

type Reachable = { nonskippedAttributesBeforeChange(isTouch: boolean): Record<string, unknown> };

function originalAttributesOf(customer: Customer): Record<string, unknown> {
  return (new EventsBase(customer, false) as unknown as Reachable).nonskippedAttributesBeforeChange(
    false,
  );
}

async function changesets(customer: Customer): Promise<unknown[]> {
  const result: unknown[] = [];
  for (const version of await customer.versions) {
    result.push((await version.changeset())!.toHash());
  }
  return result;
}

describe("PaperTrail serializers", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("with YAML serializer", () => {
    it("saves the expected YAML in the object column", async () => {
      const customer = await Customer.create({ name: "Some text." });
      const originalAttributes = originalAttributesOf(customer);
      await customer.update({ name: "Some more text." });
      const versions = await customer.versions.toArray();
      expect(versions.length).toBe(2);
      expect(await versions[0].reify()).toBeNull();
      expect(((await versions[1].reify()) as Customer).name).toBe("Some text.");
      expect(Object.fromEntries(YAML.load(versions[1].object as string) as never)).toEqual(
        originalAttributes,
      );
      expect(versions[1].object).toBe(YAML.dump(originalAttributes));
    });
  });

  describe("with JSON Serializer", () => {
    beforeEach(() => {
      PaperTrail.configure((config) => {
        config.serializer = PaperTrail.Serializers.JSON;
      });
    });

    afterEach(() => {
      PaperTrail.config().serializer = PaperTrail.Serializers.YAML;
    });

    it("reify with JSON serializer", async () => {
      const customer = await Customer.create({ name: "Some text." });
      const originalAttributes = originalAttributesOf(customer);
      await customer.update({ name: "Some more text." });
      const versions = await customer.versions.toArray();
      expect(versions.length).toBe(2);
      expect(await versions[0].reify()).toBeNull();
      expect(((await versions[1].reify()) as Customer).name).toBe("Some text.");
      expect(ActiveSupportJSON.decode(versions[1].object as string)).toEqual(originalAttributes);
      expect(versions[1].object).toBe(ActiveSupportJSON.encode(originalAttributes));
    });

    describe("#changeset", () => {
      it("returns the expected hash", async () => {
        const customer = await Customer.create({ name: "Some text." });
        await customer.update({ name: "Some more text." });
        const initialChangeset = { name: [null, "Some text."], id: [null, customer.id] };
        const secondChangeset = { name: ["Some text.", "Some more text."] };
        const actual = await changesets(customer);
        expect(actual[0]).toEqual(initialChangeset);
        expect(actual[1]).toEqual(secondChangeset);
      });
    });
  });

  describe("with Custom Serializer", () => {
    beforeEach(() => {
      PaperTrail.configure((config) => {
        config.serializer = CustomJsonSerializer;
      });
    });

    afterEach(() => {
      PaperTrail.config().serializer = PaperTrail.Serializers.YAML;
    });

    it("reify with custom serializer", async () => {
      const customer = await Customer.create();
      const originalAttributes = Object.fromEntries(
        Object.entries(originalAttributesOf(customer)).filter(([, v]) => v != null),
      );
      await customer.update({ name: "Some more text." });
      const versions = await customer.versions.toArray();
      expect(versions.length).toBe(2);
      expect(await versions[0].reify()).toBeNull();
      expect(((await versions[1].reify()) as Customer).name).toBeNull();
      expect(ActiveSupportJSON.decode(versions[1].object as string)).toEqual(originalAttributes);
      expect(versions[1].object).toBe(ActiveSupportJSON.encode(originalAttributes));
    });

    describe("#changeset", () => {
      it("store object_changes", async () => {
        const customer = await Customer.create();
        await customer.update({ name: "banana" });
        const actual = await changesets(customer);
        expect(actual[0]).toEqual({ id: [null, customer.id] });
        expect(actual[1]).toEqual({ name: [null, "banana"] });
      });
    });
  });
});
