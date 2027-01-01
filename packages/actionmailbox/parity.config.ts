import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [{ name: "actionmailbox", tsRoot: "packages/actionmailbox/lib", testRoot: "packages/actionmailbox/test/", privates: true, loaderRoot: "app/controllers" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the package's own `app/` directory.",
        files: {
          "actionmailbox:base_controller.rb": "app/controllers/action-mailbox/base-controller.ts",
          "actionmailbox:ingresses/mailgun/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/mailgun/inbound-emails-controller.ts",
          "actionmailbox:ingresses/mandrill/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/mandrill/inbound-emails-controller.ts",
          "actionmailbox:ingresses/postmark/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/postmark/inbound-emails-controller.ts",
          "actionmailbox:ingresses/relay/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/relay/inbound-emails-controller.ts",
          "actionmailbox:ingresses/sendgrid/inbound_emails_controller.rb": "app/controllers/action-mailbox/ingresses/sendgrid/inbound-emails-controller.ts",
          "actionmailbox:conductor/base_controller.rb": "app/controllers/trails/conductor/base-controller.ts",
          "actionmailbox:conductor/action_mailbox/inbound_emails_controller.rb": "app/controllers/trails/conductor/action-mailbox/inbound-emails-controller.ts",
          "actionmailbox:conductor/action_mailbox/inbound_emails/sources_controller.rb": "app/controllers/trails/conductor/action-mailbox/inbound-emails/sources-controller.ts",
          "actionmailbox:conductor/action_mailbox/incinerates_controller.rb": "app/controllers/trails/conductor/action-mailbox/incinerates-controller.ts",
          "actionmailbox:conductor/action_mailbox/reroutes_controller.rb": "app/controllers/trails/conductor/action-mailbox/reroutes-controller.ts",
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
