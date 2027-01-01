const CHANGE = ["edit", "update"];

const HEADINGS: Record<string, string | { start: string; change: string } | undefined> = {
  sessions: "devise.sessions.new.sign_in",
  registrations: {
    start: "devise.registrations.new.sign_up",
    change: "devise.registrations.edit.title",
  },
  passwords: {
    start: "devise.passwords.new.forgot_your_password",
    change: "devise.passwords.edit.change_your_password",
  },
  confirmations: "devise.confirmations.new.resend_confirmation_instructions",
  unlocks: "devise.unlocks.new.resend_unlock_instructions",
  invitations: {
    start: "devise.invitations.new.header",
    change: "devise.invitations.edit.header",
  },
  password_expired: "devise.password-expired.show.renew_your_password",
  paranoid_verification_code: "devise.paranoid-verification-code.show.submit_verification_code",
  passkeys: "passkey-users.passkeys.new.add",
  second_factor_webauthn_credentials: "passkey-users.second-factor-webauthn-credentials.new.add",
  two_factor_authentications: "passkey-users.two-factor-authentications.new.heading",
};

interface DevisePage {
  readonly actionName: string;
  controllerName(): string;
  resourceClass(): { modelName: { human(): string } };
  t(key: string, options?: { resource: string }): string;
}

export const TitlesHelper = {
  /**
   * What a Devise page is, and for which account type, in the chosen language. Most of these views
   * come from a gem, and none of them sets a title.
   */
  deviseTitle(this: DevisePage): string {
    const heading = HEADINGS[this.controllerName()];
    if (heading == null) {
      throw new Error(`Add ${this.controllerName()} to HEADINGS in app/helpers/titles-helper.ts`);
    }
    const isChange = CHANGE.includes(this.actionName);
    const key = typeof heading === "string" ? heading : heading[isChange ? "change" : "start"];
    const resource = this.resourceClass().modelName.human();
    const title = this.t(key, { resource });
    return title.includes(resource) ? title : `${title} (${resource})`;
  },
};
