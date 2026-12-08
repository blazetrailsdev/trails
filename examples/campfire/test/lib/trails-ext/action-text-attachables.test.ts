import { describe, expect, it } from "vitest";
import { ActionText } from "@blazetrails/actiontext";
import { Fragment } from "@blazetrails/actiontext/fragment";
import { Base64, Marshal } from "@blazetrails/ruby-compat";
import { fixture, useTestCase } from "../../test-helper.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

async function attachmentFrom(html: string): Promise<{ attachable: unknown }> {
  const node = [...Fragment.wrap(html).findAll(ActionText.Attachment!.tagName)][0];
  return await ActionText.Attachment!.fromNode(node);
}

describe("ActionText::AttachmentTest", () => {
  useTestCase();

  it("from_node", async () => {
    const user = await users("david");
    const attachment = await attachmentFrom(
      `<action-text-attachment sgid="${user.attachableSgid()}"></action-text-attachment>`,
    );
    expect((attachment.attachable as User).id).toBe(user.id);
  });

  it("from_node with a Rails 7 SGID", async () => {
    const user = await users("david");
    const gid = String(user.toGid());
    const marshaledGid = Base64.urlsafeEncode64(Marshal.dump(gid));
    const rails7Payload = { _rails: { message: marshaledGid, exp: null, pur: "attachable" } };
    const rails7Message = Base64.strictEncode64(JSON.stringify(rails7Payload));
    const rails7Sgid = `${rails7Message}--invalidsignature`;

    const attachment = await attachmentFrom(
      `<action-text-attachment sgid="${rails7Sgid}"></action-text-attachment>`,
    );
    expect((attachment.attachable as User).id).toBe(user.id);
  });

  it("from_node with an invalid SGID", async () => {
    const sgid = String(
      (await rooms("pets")).toSgid({
        expiresIn: null,
        for: (ActionText.Attachable as unknown as { LOCATOR_NAME: string }).LOCATOR_NAME,
      }),
    );

    const attachment = await attachmentFrom(
      `<action-text-attachment sgid="${sgid}invalid"></action-text-attachment>`,
    );
    expect(attachment.attachable).toBeInstanceOf(
      (ActionText as unknown as { Attachables: { MissingAttachable: new () => object } })
        .Attachables.MissingAttachable,
    );
  });
});
