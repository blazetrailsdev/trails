import { Devise } from "@blazetrails/devise/namespaces.js";

declare module "@blazetrails/devise/namespaces.js" {
  interface DeviseModels {
    TwoFactorAuthenticatable?: typeof import("./models/two-factor-authenticatable.js").TwoFactorAuthenticatable;
    TwoFactorBackupable?: typeof import("./models/two-factor-backupable.js").TwoFactorBackupable;
  }

  interface DeviseNamespace {
    otpSecretLength: number;
    otpAllowedDrift: number;
    otpSecretEncryptionKey: string | null;
    otpEncryptedAttributeOptions: Record<string, unknown> | null;
    otpBackupCodeLength: number;
    otpNumberOfBackupCodes: number;
  }
}

export { Devise };
