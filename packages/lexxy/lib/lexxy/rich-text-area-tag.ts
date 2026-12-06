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
    if (rbObjRespondTo(value, "toStr")) value = String(value);

    if (options["name"] == null || options["name"] === false) options["name"] = name;
    if (options["value"] == null || options["value"] === false) options["value"] = value;
    if (options["class"] == null || options["class"] === false) options["class"] = "lexxy-content";
    if (options["data"] == null || options["data"] === false) options["data"] = {};
    const data = options["data"] as Options;
    if (data["direct_upload_url"] == null || data["direct_upload_url"] === false) {
      data["direct_upload_url"] = this.mainApp.trailsDirectUploadsUrl();
    }
    if (data["blob_url_template"] == null || data["blob_url_template"] === false) {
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
        if (rbObjRespondTo(this, "prefixPartialPathWithControllerNamespace=")) {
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
              const contentType: unknown = node.get("content-type");
              if (contentType == null || contentType === false)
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
