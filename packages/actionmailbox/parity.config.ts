import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  marks: ["promise-count"],
  units: [{ name: "actionmailbox", tsRoot: "packages/actionmailbox/lib", testRoot: "packages/actionmailbox/test/", privates: true }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The TS file's name or directory differs from the Ruby one: an engine's app/ layout, a renamed gem entry file, or a module folded into the file trails ports it with.",
        files: {
          "actionmailbox:base_controller.rb": "app/controllers/action-mailbox/base-controller.ts",
          "actionmailbox:ingresses/mailgun/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/mailgun/inbound-emails-controller.ts",
          "actionmailbox:ingresses/mandrill/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/mandrill/inbound-emails-controller.ts",
          "actionmailbox:ingresses/postmark/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/postmark/inbound-emails-controller.ts",
          "actionmailbox:ingresses/relay/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/relay/inbound-emails-controller.ts",
          "actionmailbox:ingresses/sendgrid/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/sendgrid/inbound-emails-controller.ts",
          "actionmailbox:action_mailbox/inbound_emails_controller.rb": "app/controllers/trails/conductor/action-mailbox/inbound-emails-controller.ts",
          "actionmailbox:action_mailbox/inbound_emails/sources_controller.rb": "app/controllers/trails/conductor/action-mailbox/inbound-emails/sources-controller.ts",
          "actionmailbox:action_mailbox/incinerates_controller.rb": "app/controllers/trails/conductor/action-mailbox/incinerates-controller.ts",
          "actionmailbox:action_mailbox/reroutes_controller.rb": "app/controllers/trails/conductor/action-mailbox/reroutes-controller.ts",
          "actionmailbox:inbound_email.rb": "app/models/action-mailbox/inbound-email.ts",
          "actionmailbox:inbound_email/incineratable.rb": "app/models/action-mailbox/inbound-email/incineratable.ts",
          "actionmailbox:inbound_email/incineratable/incineration.rb": "app/models/action-mailbox/inbound-email/incineratable/incineration.ts",
          "actionmailbox:inbound_email/message_id.rb": "app/models/action-mailbox/inbound-email/message-id.ts",
          "actionmailbox:inbound_email/routable.rb": "app/models/action-mailbox/inbound-email/routable.ts",
          "actionmailbox:record.rb": "app/models/action-mailbox/record.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
