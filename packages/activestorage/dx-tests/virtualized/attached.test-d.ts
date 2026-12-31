import { Base } from "@blazetrails/activerecord";
import { Blob, type Many, type One } from "@blazetrails/activestorage";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { describe, expectTypeOf, it } from "vitest";

class User extends Base {
  static {
    this.hasOneAttached("avatar", { dependent: "purge_later" });
    this.hasManyAttached("photos", { service: "s3" });
    // @ts-expect-error Ruby raises ArgumentError: unknown keyword: :services
    this.hasOneAttached("banner", { services: "s3" });
  }
}

describe("attachments", () => {
  it("are declared on the model", async () => {
    const user = new User();
    expectTypeOf(user.avatar).toEqualTypeOf<One>();
    expectTypeOf(await user.avatar.download()).toEqualTypeOf<Uint8Array | null>();
    expectTypeOf(await user.avatar.download((chunk) => chunk.byteLength)).toEqualTypeOf<
      void | null
    >();
    expectTypeOf(user.photos).toEqualTypeOf<Many>();
    expectTypeOf(user.setAvatar("signed-id")).toEqualTypeOf<Promise<void>>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'avatars' for a User
    void user.avatars;
  });
});

describe("Blob", () => {
  it("is uploaded, downloaded and signed", async () => {
    const blob = await Blob.createAndUploadBang({ io: new StringIO("a"), filename: "a.txt" });
    expectTypeOf(blob).toEqualTypeOf<Blob>();
    expectTypeOf(blob.signedId()).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises ArgumentError: missing keyword: :filename
    await Blob.createAndUploadBang({ io: new StringIO("a") });
  });
});
