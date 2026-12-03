import { isPresent, type SafeBuffer } from "@blazetrails/activesupport";
import { Attachment, Fragment } from "@blazetrails/actiontext";
import { classModule, rbObjRespondTo } from "@blazetrails/ruby-compat";
import type { Html5Node } from "@blazetrails/nokogiri";

type Options = Record<string, unknown>;

interface TagHelperHost {
  mainApp: {
    trailsDirectUploadsUrl(): unknown;
    trailsServiceBlobUrl(signedId: string, filename: string): unknown;
  };
  contentTag(
    name: string,
    content: unknown,
    options: Options,
    escape?: boolean,
    block?: () => unknown,
  ): SafeBuffer;
  renderActionTextAttachment(attachment: unknown): Promise<unknown>;
  prefixPartialPathWithControllerNamespace?: boolean;
}

const blank = (v: unknown): boolean => v == null || v === false;

export class TagHelper {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @missingRailsArgs rails_service_blob_url — PERMANENT */
  async lexxyRichTextareaTag(
    this: TagHelperHost & TagHelper,
    name: unknown,
    value: unknown = null,
    options: Options = {},
    block?: () => unknown,
  ): Promise<SafeBuffer> {
    options = { ...options };

    value = await this.renderCustomAttachmentsIn(value);
    if (rbObjRespondTo(value, "toStr")) value = (value as { toStr(): string }).toStr();

    if (blank(options["name"])) options["name"] = name;
    if (blank(options["value"])) options["value"] = value;
    if (blank(options["class"])) options["class"] = "lexxy-content";
    if (blank(options["data"])) options["data"] = {};
    const data = options["data"] as Options;
    if (blank(data["direct_upload_url"])) {
      data["direct_upload_url"] = this.mainApp.trailsDirectUploadsUrl();
    }
    if (blank(data["blob_url_template"])) {
      data["blob_url_template"] = this.mainApp.trailsServiceBlobUrl("::signed_id", "::filename");
    }

    const editorTag = this.contentTag("lexxy-editor", "", options, undefined, block);
    return editorTag;
  }

  declare lexxyRichTextAreaTag: TagHelper["lexxyRichTextareaTag"];

  /** @internal */
  async renderCustomAttachmentsIn(this: TagHelperHost, value: unknown): Promise<unknown> {
    if (rbObjRespondTo(value, "body")) {
      const html = (value as { readonly bodyBeforeTypeCast: unknown }).bodyBeforeTypeCast;
      if (isPresent(html)) {
        if (rbObjRespondTo(this, "prefixPartialPathWithControllerNamespace")) {
          this.prefixPartialPathWithControllerNamespace = false;
        }
        return Fragment.wrap(html).replace(
          (Attachment as unknown as { tagName: string }).tagName,
          async (node: Html5Node) => {
            if (!isPresent(node.get("url"))) {
              const attachment = await (
                Attachment as unknown as {
                  fromNode(node: Html5Node): Promise<{ contentType: unknown }>;
                }
              ).fromNode(node);
              node.set(
                "content",
                JSON.stringify(String(await this.renderActionTextAttachment(attachment))),
              );
              if (blank(node.get("content-type")))
                node.set("content-type", String(attachment.contentType));
            }
            return node;
          },
        );
      }
      return null;
    } else {
      return value;
    }
  }
}

TagHelper.prototype.lexxyRichTextAreaTag = TagHelper.prototype.lexxyRichTextareaTag;
