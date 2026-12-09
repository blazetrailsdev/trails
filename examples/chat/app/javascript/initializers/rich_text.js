import * as Lexxy from "lexxy"
import ChatRichTextExtension from "lib/rich_text/campfire_extension"

Lexxy.configure({
  global: {
    // Keep the content type of mention attachments (application/vnd.campfire.mention)
    // that Chat has used since its Trix days
    attachmentContentTypeNamespace: "campfire",
    extensions: [ ChatRichTextExtension ]
  },
  default: {
    // Chat sends files as separate messages via the composer's own
    // attach button, never through the editor
    toolbar: { attachments: false },

    // Trix offered a single heading level, rendered as h1
    headings: [ "h1" ]
  }
})
