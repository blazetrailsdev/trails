import { beforeEach, describe, expect, it } from "vitest";
import { Attachable, Attachment, Fragment, MissingAttachable } from "@blazetrails/actiontext";
import { fixture, useTestCase } from "../test-helper.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

describe("ActionTextAttachmentTest", () => {
  useTestCase();
  let user: User;

  beforeEach(async () => {
    user = await fixture<User>("users", "david");
  });

  it("lookup user attachable with invalid sgid", async () => {
    const [message] = user.attachableSgid().split("--");

    const html = `<action-text-attachment sgid="${message}--invalid"></action-text-attachment>`;
    const node = Fragment.wrap(html).findAll(Attachment.tagName).first()!;

    const attachment = await Attachment.fromNode(node);
    expect((attachment.attachable as User).id).toEqual(user.id);
    expect(attachment.attachable).toBeInstanceOf(user.constructor);
  });

  it("lookup attachable with nil sgid", async () => {
    const html = `<action-text-attachment></action-text-attachment>`;
    const node = Fragment.wrap(html).findAll(Attachment.tagName).first()!;

    const attachment = await Attachment.fromNode(node);
    expect(attachment.attachable).toBeInstanceOf(MissingAttachable);
  });

  it("lookup invalid sgid for an attachable requiring a valid sgid", async () => {
    const room = await fixture<Room>("rooms", "pets");
    const [message] = (room as unknown as { toSgid(o: object): { toString(): string } })
      .toSgid({ expiresIn: null, for: Attachable.LOCATOR_NAME })
      .toString()
      .split("--");

    const html = `<action-text-attachment sgid="${message}--invalid"></action-text-attachment>`;
    const node = Fragment.wrap(html).findAll(Attachment.tagName).first()!;

    const attachment = await Attachment.fromNode(node);
    expect(attachment.attachable).toBeInstanceOf(MissingAttachable);
  });
});
