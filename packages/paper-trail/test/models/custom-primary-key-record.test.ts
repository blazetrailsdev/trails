import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { CustomPrimaryKeyRecord, CustomPrimaryKeyRecordVersion } from "../dummy-app/app/models.js";

describe("CustomPrimaryKeyRecord", () => {
  useTransactionalFixtures();

  it("is expected to be_versioned", () => {
    expect(new CustomPrimaryKeyRecord()).beVersioned();
  });

  describe("#versions", () => {
    it(
      "returns instances of CustomPrimaryKeyRecordVersion",
      { meta: { versioning: true } },
      async () => {
        const customPrimaryKeyRecord = await CustomPrimaryKeyRecord.createBang();
        await customPrimaryKeyRecord.updateBang({ name: "bob" });
        const version = await customPrimaryKeyRecord.versions.last();
        expect(version).toBeInstanceOf(CustomPrimaryKeyRecordVersion);
        const versionFromDb = (await CustomPrimaryKeyRecordVersion.last())!;
        expect(await versionFromDb.reify()).toBeInstanceOf(CustomPrimaryKeyRecord);
        await customPrimaryKeyRecord.destroy();
        expect(await (await CustomPrimaryKeyRecordVersion.last())!.reify()).toBeInstanceOf(
          CustomPrimaryKeyRecord,
        );
      },
    );
  });
});
