import "../../constants.devise-invitable-install-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class InstallGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "DeviseInvitable::Generators::InstallGenerator" });
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.hookFor("orm", { as: "devise-invitable-install" });
    this.methodAdded("addConfigOptionsToInitializer");
    this.methodAdded("copyLocale");
  }

  /** @missingRailsArgs inject_into_file — PERMANENT */
  async addConfigOptionsToInitializer(): Promise<unknown> {
    const deviseInitializerPath = "config/initializers/devise.ts";
    if (await File.isExistAsync(deviseInitializerPath)) {
      const oldContent = await File.readAsync(deviseInitializerPath);

      if (/^\s*\/\/ ==> Configuration for :invitable\n/m.test(oldContent)) {
        return false;
      } else {
        return await this.injectIntoFile(
          deviseInitializerPath,
          { before: "  // ==> Configuration for :confirmable\n" },
          () => `  // ==> Configuration for :invitable
  // The period the generated invitation token is valid.
  // After this period, the invited resource won't be able to accept the invitation.
  // When inviteFor is 0 (the default), the invitation won't expire.
  // config.inviteFor = weeks(2);

  // Number of invitations users can send.
  // - If invitationLimit is null, there is no limit for invitations, users can
  // send unlimited invitations, invitation_limit column is not used.
  // - If invitationLimit is 0, users can't send invitations by default.
  // - If invitationLimit n > 0, users can send n invitations.
  // You can change invitation_limit column for some users so they can send more
  // or less invitations, even with global invitationLimit = 0
  // Default: null
  // config.invitationLimit = 5;

  // The key to be used to check existing users when sending an invitation
  // and the regexp used to test it when validateOnInvite is not set.
  // config.inviteKey = { email: /^[^@]+@[^@]+$/ };
  // config.inviteKey = { email: /^[^@]+@[^@]+$/, username: null };

  // Ensure that invited record is valid.
  // The invitation won't be sent if this check fails.
  // Default: false
  // config.validateOnInvite = true;

  // Resend invitation if user with invited status is invited again
  // Default: true
  // config.resendInvitation = false;

  // Create a placeholder resource as soon as an invitation is sent. When false,
  // the resource is created only after the invitation is accepted.
  // Default: false
  // config.createResourceOnInvitation = true;

  // Store invite keys until delivery so skipped invitations without placeholder
  // resources can be delivered later. Keys are cleared after successful delivery.
  // Default: false
  // config.storeInviteKeysUntilDelivery = true;

  // Deliver invitation emails with the configured invitation delivery job.
  // Other Devise notifications still use sendDeviseNotification.
  // Default: false
  // config.deliverInvitationLater = true;

  // Active Job class and queue used by invitation.deliverLater. Configure a
  // custom job class when invitations should inherit from ApplicationJob or use
  // application-specific retry and callback behavior.
  // config.invitationDeliveryJob = "MyInvitationDeliveryJob";
  // config.invitationDeliveryQueueName = "mailers";

  // Supersede other pending invitations for the same invite keys when one is
  // accepted. Disable this only for independently acceptable invitation data.
  // Default: true
  // config.supersedeOtherInvitationsOnAccept = false;

  // The column name used for counter_cache column. If this is null,
  // the invitedBy association is declared without counterCache.
  // Default: null
  // config.invitedByCounterCache = "invitations_count";

  // Auto-login after the user accepts the invite. If this is false,
  // the user will need to manually log in after accepting the invite.
  // Default: true
  // config.allowInsecureSignInAfterAccept = false;

`,
        );
      }
    }
    return null;
  }

  /** @missingRailsArgs copy_file — PERMANENT */
  async copyLocale(): Promise<void> {
    await this.copyFile("../../../config/locales/en.ts", "config/locales/devise-invitable.en.ts");
  }
}

await InstallGenerator.desc(
  "Install the invitations store, add configuration, and copy the English locale.",
);
