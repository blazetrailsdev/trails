import { describe, it, expect } from "vitest";
import { Company } from "../models/company.js";
import { fixtures } from "../support/use-fixtures.js";
import { Base } from "../../lib/base.js";
import { StringType, ValueType } from "@blazetrails/activemodel";
import { NormalizedValueType } from "@blazetrails/activemodel";

class NormalizedCompany extends Company {}
class OtherCompany extends Company {}
class ReloadedCompany extends Company {}
class RefreshedCompany extends Company {}

const defTypeFor = (klass: typeof Company, name: string) => klass.typeForAttribute(name);

describe("STI subclass normalizes", () => {
  fixtures([]);

  it("does not leak the decorated cast type onto the STI base or siblings", async () => {
    await NormalizedCompany.loadSchema();
    await Company.loadSchema();

    NormalizedCompany.normalizes("name", {
      with: (name: unknown) => (typeof name === "string" ? name.trim().toUpperCase() : name),
    });

    expect(NormalizedCompany.typeForAttribute("name").cast("  acme  ")).toBe("ACME");
    expect(Company.typeForAttribute("name").cast("  acme  ")).toBe("  acme  ");
    expect(OtherCompany.typeForAttribute("name").cast("  acme  ")).toBe("  acme  ");

    expect(new NormalizedCompany({ name: "  acme  " }).name).toBe("ACME");
    expect(new Company({ name: "  acme  " }).name).toBe("  acme  ");
  });

  it("keeps the subclass decoration across a schema reset and re-reflection", async () => {
    await ReloadedCompany.loadSchema();
    await Company.loadSchema();

    ReloadedCompany.normalizes("name", {
      with: (name: unknown) => (typeof name === "string" ? name.trim().toUpperCase() : name),
    });
    expect(ReloadedCompany.typeForAttribute("name").cast("  acme  ")).toBe("ACME");

    await ReloadedCompany.resetColumnInformation();
    await Company.loadSchema();
    await ReloadedCompany.loadSchema();

    expect(ReloadedCompany.typeForAttribute("name").cast("  acme  ")).toBe("ACME");
    expect(Company.typeForAttribute("name").cast("  acme  ")).toBe("  acme  ");
  });

  it("re-reflects a subclass whose key set is unchanged after a base reset", async () => {
    await RefreshedCompany.loadSchema();
    await Company.loadSchema();

    RefreshedCompany.normalizes("description", { with: (value: unknown) => value });
    const defsOf = (klass: typeof Company) => klass.columnsHash();
    expect(Object.keys(defsOf(Company)).every((k) => k in defsOf(RefreshedCompany))).toBe(true);
    const staleDefs = defsOf(RefreshedCompany);

    await Company.resetColumnInformation();
    await Company.loadSchema();
    await RefreshedCompany.loadSchema();

    expect(defsOf(RefreshedCompany)).not.toBe(staleDefs);
    expect(Object.keys(defsOf(Company)).every((k) => k in defsOf(RefreshedCompany))).toBe(true);
    expect(defTypeFor(RefreshedCompany, "description").cast("x")).toBe("x");
  });
});

describe("NormalizedValueType equality", () => {
  const build = (
    castType: ValueType,
    normalizer: (value: unknown) => unknown,
    normalizeNil = false,
  ) => new NormalizedValueType({ castType, normalizer, normalizeNil });

  it("does not answer equality from the wrapped cast type", () => {
    const castType = new StringType();
    const normalizer = (value: unknown) => value;

    expect(build(castType, normalizer).equals(castType)).toBe(false);
    expect(
      build(castType, normalizer).equals(build(castType, normalizer) as unknown as ValueType),
    ).toBe(true);
  });

  it("distinguishes normalizer and apply_to_nil", () => {
    const castType = new StringType();
    const normalizer = (value: unknown) => value;

    expect(
      build(castType, normalizer).equals(build(castType, (value) => value) as unknown as ValueType),
    ).toBe(false);
    expect(
      build(castType, normalizer).equals(build(castType, normalizer, true) as unknown as ValueType),
    ).toBe(false);
  });
});

describe("NormalizedValueType inspect", () => {
  it("does not delegate inspect to the cast type", () => {
    const castType = new ValueType();
    (castType as unknown as { inspect(): string }).inspect = () => "delegated";
    const type = new NormalizedValueType({ castType, normalizer: (v) => v, normalizeNil: false });
    const inspected = type.inspect();
    expect(inspected).not.toBe("delegated");
    expect(inspected).toMatch(
      /^#<ActiveModel::Attributes::Normalization::NormalizedValueType:0x[0-9a-f]{16} /,
    );
    expect(inspected).toContain("@cast_type=delegated");
    expect(inspected).toContain("@normalize_nil=false");
    expect(inspected).toContain("@normalizer=");
    expect(type.inspect()).toBe(inspected);
  });
});

describe("normalizes on Base", () => {
  fixtures([]);

  it("normalizes attributes before persistence", async () => {
    class NormalizedUser extends Base {
      declare name: string;
      static tableName = "aircraft";
      static {
        this.normalizes("name", {
          with: (name: unknown) => (typeof name === "string" ? name.trim().toLowerCase() : name),
        });
      }
    }

    const user = await NormalizedUser.create({ name: "  ALICE  " });
    expect(user.name).toBe("alice");
  });
});
