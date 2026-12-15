import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { JSON, MessageVerifiers } from "@blazetrails/activesupport";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";

import { assertNoChanges, assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { assertDeprecated } from "@blazetrails/activesupport/testing/deprecation";
import { travel, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { Base, RecordNotFound } from "../../lib/index.js";
import { UnknownPrimaryKey } from "../../lib/errors.js";
import { deprecator } from "../../lib/deprecator.js";
import { messageVerifiers, setMessageVerifiers } from "../../lib/active-record.js";
import { CpkOrder } from "../models/cpk.js";
import { Account } from "../models/account.js";
import { Toy } from "../models/toy.js";
import { Company } from "../models/company.js";
import { Matey } from "../models/matey.js";
import { fixtures } from "../support/use-fixtures.js";

const MINUTE = 60;

describe("SignedIdTest", () => {
  class GetSignedIDInCallback extends Base {
    static tableName = "accounts";
    signedIdFromCallback: string | null = null;
    static {
      this.afterCreate(function (record: GetSignedIDInCallback) {
        record.signedIdFromCallback = (record as any).signedId();
      });
    }
  }

  fixtures(["accounts", "toys", "companies", "cpkOrders"]);

  beforeAll(async () => {
    constSet(TopLevel, "Account", Account);
    constSet(TopLevel, "Company", Company);
    constSet(TopLevel, "Toy", Toy);
  });

  let originalMessageVerifiers: ReturnType<typeof messageVerifiers>;
  let account: Account;
  let toy: Toy;
  let cpkOrder: CpkOrder;
  let modelClassMemo: typeof Account | null;
  let modelSubclassMemo: typeof Account | null;
  let modelMemo: Account | null;

  const modelClass = (): typeof Account => (modelClassMemo ??= class extends Account {});
  const modelSubclass = (): typeof Account => (modelSubclassMemo ??= class extends modelClass() {});
  const model = async (): Promise<Account> => (modelMemo ??= (await modelClass().first())!);

  beforeEach(async () => {
    modelClassMemo = null;
    modelSubclassMemo = null;
    modelMemo = null;
    originalMessageVerifiers = messageVerifiers();
    setMessageVerifiers(new MessageVerifiers(() => "secret").rotateDefaults());

    account = (await Account.first())!;
    toy = (await Toy.first())!;
    cpkOrder = (await CpkOrder.first())!;
  });

  afterEach(() => {
    travelBack();
    setMessageVerifiers(originalMessageVerifiers);
  });

  it("find signed record", async () => {
    expect((await Account.findSigned((account as any).signedId()))?.id).toBe(account.id);
  });

  it("find signed record on relation", async () => {
    expect((await Account.where("1=1").findSigned((account as any).signedId()))?.id).toBe(
      account.id,
    );

    expect(await Account.where("1=0").findSigned((account as any).signedId())).toBeNull();
  });

  it("find signed record with custom primary key", async () => {
    expect((await Toy.findSigned((toy as any).signedId()))?.id).toEqual((toy as any).id);
  });

  it("find signed record with composite primary key", async () => {
    expect((await CpkOrder.findSigned((cpkOrder as any).signedId()))?.id).toEqual(cpkOrder.id);
  });

  it("find signed record on relation with composite primary key", async () => {
    expect((await CpkOrder.where("1=1").findSigned((cpkOrder as any).signedId()))?.id).toEqual(
      cpkOrder.id,
    );

    expect(await CpkOrder.where("1=0").findSigned((cpkOrder as any).signedId())).toBeNull();
  });

  it("find signed record for single table inheritance (STI Models)", async () => {
    const company = (await Company.first())!;
    expect((await Company.findSigned((company as any).signedId()))?.id).toBe(company.id);
  });

  it("find signed record raises UnknownPrimaryKey when a model has no primary key", async () => {
    const error = await assertRaises([UnknownPrimaryKey], {}, () =>
      Matey.findSigned("this will not be even verified"),
    );
    expect(error.message).toBe("Unknown primary key for table mateys in model Matey.");
  });

  it("find signed record with a bang", async () => {
    expect((await Account.findSignedBang((account as any).signedId())).id).toBe(account.id);
  });

  it("find signed record with a bang on relation", async () => {
    expect((await Account.where("1=1").findSignedBang((account as any).signedId())).id).toBe(
      account.id,
    );

    await expect(Account.where("1=0").findSignedBang((account as any).signedId())).rejects.toThrow(
      RecordNotFound,
    );
  });

  it("find signed record with a bang with custom primary key", async () => {
    expect((await Toy.findSignedBang((toy as any).signedId())).id).toEqual((toy as any).id);
  });

  it("find signed record with a bang with composite primary key", async () => {
    expect((await CpkOrder.findSignedBang((cpkOrder as any).signedId())).id).toEqual(cpkOrder.id);
  });

  it("find signed record with a bang for single table inheritance (STI Models)", async () => {
    const company = (await Company.first())!;
    expect((await Company.findSignedBang((company as any).signedId())).id).toBe(company.id);
  });

  it("fail to find record from broken signed id", async () => {
    expect(await Account.findSigned("this won't find anything")).toBeNull();
  });

  it("find signed record within expiration duration", async () => {
    expect((await Account.findSigned((account as any).signedId({ expiresIn: MINUTE })))?.id).toBe(
      account.id,
    );
  });

  it("fail to find signed record within expiration duration", async () => {
    const signedId = (account as any).signedId({ expiresIn: MINUTE });
    travel(2 * MINUTE);
    expect(await Account.findSigned(signedId)).toBeNull();
  });

  it("fail to find record from that has since been destroyed", async () => {
    const signedId = (account as any).signedId({ expiresIn: MINUTE });
    await account.destroy();
    expect(await Account.findSigned(signedId)).toBeNull();
  });

  it("find signed record within expiration time", async () => {
    expect(
      (
        await Account.findSigned(
          (account as any).signedId({ expiresAt: Temporal.Now.instant().add({ minutes: 1 }) }),
        )
      )?.id,
    ).toBe(account.id);
  });

  it("fail to find signed record within expiration time", async () => {
    const signedId = (account as any).signedId({
      expiresAt: Temporal.Now.instant().add({ minutes: 1 }),
    });
    travel(2 * MINUTE);
    expect(await Account.findSigned(signedId)).toBeNull();
  });

  it("find signed record with purpose", async () => {
    expect(
      (await Account.findSigned((account as any).signedId({ purpose: "v1" }), { purpose: "v1" }))
        ?.id,
    ).toBe(account.id);
  });

  it("fail to find signed record with purpose", async () => {
    expect(await Account.findSigned((account as any).signedId({ purpose: "v1" }))).toBeNull();

    expect(
      await Account.findSigned((account as any).signedId({ purpose: "v1" }), { purpose: "v2" }),
    ).toBeNull();
  });

  it("finding record from broken signed id raises on the bang", async () => {
    await expect(Account.findSignedBang("this will blow up")).rejects.toThrow();
  });

  it("find signed record with a bang within expiration duration", async () => {
    expect(
      (await Account.findSignedBang((account as any).signedId({ expiresIn: MINUTE }))).id,
    ).toBe(account.id);
  });

  it("finding signed record outside expiration duration raises on the bang", async () => {
    const signedId = (account as any).signedId({ expiresIn: MINUTE });
    travel(2 * MINUTE);

    await expect(Account.findSignedBang(signedId)).rejects.toThrow();
  });

  it("finding signed record that has been destroyed raises on the bang", async () => {
    const signedId = (account as any).signedId({ expiresIn: MINUTE });
    await account.destroy();

    await expect(Account.findSignedBang(signedId)).rejects.toThrow(RecordNotFound);
  });

  it("find signed record with bang with purpose", async () => {
    expect(
      (
        await Account.findSignedBang((account as any).signedId({ purpose: "v1" }), {
          purpose: "v1",
        })
      ).id,
    ).toBe(account.id);
  });

  it("find signed record with bang with purpose raises", async () => {
    await expect(
      Account.findSignedBang((account as any).signedId({ purpose: "v1" })),
    ).rejects.toThrow();

    await expect(
      Account.findSignedBang((account as any).signedId({ purpose: "v1" }), { purpose: "v2" }),
    ).rejects.toThrow();
  });

  it("deprecation warning for setting signed_id_verifier_secret", async () => {
    try {
      await assertDeprecated(deprecator(), () => {
        Base.signedIdVerifierSecret = "new secret";
      });
    } finally {
      deprecator().silence(() => {
        Base.signedIdVerifierSecret = null;
      });
    }
  });

  it("fail to work when signed_id_verifier_secret lambda is nil", async () => {
    const originalSecret = Base.signedIdVerifierSecret;

    deprecator().silence(() => {
      Base.signedIdVerifierSecret = () => null;
    });

    try {
      const record = await model();
      expect(() => (record as any).signedId()).toThrow(ArgumentError);
    } finally {
      deprecator().silence(() => {
        Base.signedIdVerifierSecret = originalSecret;
      });
    }
  });

  it("signed_id_verifier is ActiveRecord.message_verifiers['active_record/signed_id'] by default", () => {
    expect(modelClass().signedIdVerifier).toBe(messageVerifiers()!.get("active_record/signed_id"));
  });

  it("signed_id raises when ActiveRecord.message_verifiers has not been set", async () => {
    const record = await model();
    setMessageVerifiers(null);

    expect(() => (record as any).signedId()).toThrow(/to use signed IDs/);
  });

  it("using custom signed_id_verifier", async () => {
    modelClass().signedIdVerifier = new MessageVerifier("custom secret");
    const record = await model();
    expect((await modelClass().findSigned((record as any).signedId()))?.id).toBe(record.id);
  });

  it("signed_id_verifier behaves as class_attribute", () => {
    expect(modelClass().signedIdVerifier).toBe(Base.signedIdVerifier);
    expect(modelSubclass().signedIdVerifier).toBe(modelClass().signedIdVerifier);

    modelClass().signedIdVerifier = new MessageVerifier("secret");

    expect(modelClass().signedIdVerifier).not.toBe(Base.signedIdVerifier);
    expect(modelSubclass().signedIdVerifier).toBe(modelClass().signedIdVerifier);
  });

  it("when signed_id_verifier_secret is set, signed_id_verifier behaves as singleton instance variable", async () => {
    deprecator().silence(() => {
      modelClass().signedIdVerifierSecret = "secret";
    });

    await assertNoChanges(
      () => [Base.signedIdVerifier, modelSubclass().signedIdVerifier],
      null,
      {},
      () => {
        modelClass().signedIdVerifier = new MessageVerifier("secret");
      },
    );
  });

  it("when signed_id_verifier_secret is set, signed_id_verifier uses legacy options by default", () => {
    deprecator().silence(() => {
      modelClass().signedIdVerifierSecret = "secret";
    });

    const legacyVerifier = new MessageVerifier("secret", {
      digest: "SHA256",
      serializer: JSON,
      url_safe: true,
    });

    expect(legacyVerifier.verify(modelClass().signedIdVerifier.generate("message"))).toBe(
      "message",
    );
    expect(modelClass().signedIdVerifier.verify(legacyVerifier.generate("message"))).toBe(
      "message",
    );
  });

  it("on_rotation callback using custom verifier", async () => {
    modelClass().signedIdVerifier = new MessageVerifier("old secret");
    const oldSignedId = ((await model()) as any).signedId();

    let onRotationIsCalled = false;
    modelClass().signedIdVerifier = new MessageVerifier("new secret", {
      onRotation: () => {
        onRotationIsCalled = true;
      },
    });
    modelClass().signedIdVerifier.rotate("old secret");

    await modelClass().findSigned(oldSignedId);
    expect(onRotationIsCalled).toBeTruthy();
  });

  it("on_rotation callback using find_signed & find_signed!", async () => {
    modelClass().signedIdVerifier = new MessageVerifier("old secret");
    const oldSignedId = ((await model()) as any).signedId();

    modelClass().signedIdVerifier = new MessageVerifier("new secret");
    modelClass().signedIdVerifier.rotate("old secret");

    let onRotationIsCalled = false;
    expect(
      await (modelClass() as any).findSigned(oldSignedId, {
        onRotation: () => {
          onRotationIsCalled = true;
        },
      }),
    ).toBeTruthy();
    expect(onRotationIsCalled).toBeTruthy();

    onRotationIsCalled = false;
    expect(
      await (modelClass() as any).findSignedBang(oldSignedId, {
        onRotation: () => {
          onRotationIsCalled = true;
        },
      }),
    ).toBeTruthy();
    expect(onRotationIsCalled).toBeTruthy();
  });

  it("cannot get a signed ID for a new record", async () => {
    expect(() => (new Account() as any).signedId()).toThrow(
      /Cannot get a signed_id for a new record/,
    );
  });

  it("can get a signed ID in an after_create", async () => {
    expect((await GetSignedIDInCallback.create()).signedIdFromCallback).not.toBeNull();
  });
});
