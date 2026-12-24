import { describe, expect, it } from "vitest";
import { Company, Firm } from "../models/company.js";

describe("AbstractReflection#className", () => {
  it("keeps the leading :: of a top-level constant path", () => {
    class LeadingScopeFirm extends Firm {
      static {
        this.hasOne("scopedCompany", { className: "::Company", foreignKey: "firm_id" });
      }
    }
    const reflection = LeadingScopeFirm.reflectOnAssociation("scopedCompany")!;
    expect(reflection.className).toBe("::Company");
    expect(reflection.klass).toBe(Company);
  });
});
