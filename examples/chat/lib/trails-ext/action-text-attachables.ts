import { ActionText } from "@blazetrails/actiontext";
import { RecordNotFound } from "@blazetrails/activerecord";
import { onLoad } from "@blazetrails/activesupport";
import { GlobalID } from "@blazetrails/globalid";
import { Base64 } from "@blazetrails/ruby-compat";
import { OpengraphEmbed } from "./actiontext-opengraph-embeds.ts";

type Node = { get(name: string): string | null };

const ATTACHABLES_PERMITTED_WITH_INVALID_SIGNATURES = ["User"];

function decodeBase64(message: string): string {
  try {
    return new TextDecoder().decode(Base64.strictDecode64(message));
  } catch {
    return new TextDecoder().decode(Base64.urlsafeDecode64(message));
  }
}

async function attachableFromPossiblyExpiredSgid(sgid: string | null): Promise<unknown> {
  try {
    const message = sgid?.split("--")[0];
    if (message) {
      const encodedMessage = JSON.parse(decodeBase64(message)) as {
        _rails?: { data?: string; message?: string };
      };

      let decodedGid: string | null;
      let data: string | undefined;
      if ((data = encodedMessage._rails?.data)) {
        decodedGid = data;
      } else if ((data = encodedMessage._rails?.message)) {
        decodedGid = decodeBase64(data).match(/(gid:\/\/campfire\/[^/]+\/\d+)/)?.[0] ?? null;
      } else {
        decodedGid = null;
      }

      const model = (await GlobalID.find(decodedGid!)) as {
        constructor: { modelName: { toString(): string } };
      } | null;
      if (model) {
        return ATTACHABLES_PERMITTED_WITH_INVALID_SIGNATURES.includes(
          model.constructor.modelName.toString(),
        )
          ? model
          : null;
      }
    }
    return null;
  } catch (e) {
    if (e instanceof RecordNotFound) return null;
    throw e;
  }
}

onLoad("action_text_content", () => {
  const Attachment = ActionText.Attachment!;
  Attachment.fromNode = async function (
    this: typeof Attachment,
    node: never,
    attachable: unknown = null,
  ) {
    return new this(
      node,
      attachable ??
        (await OpengraphEmbed.fromNode(node)) ??
        (await attachableFromPossiblyExpiredSgid((node as Node).get("sgid"))) ??
        (await ActionText.Attachable!.fromNode(node)),
    );
  };
});
