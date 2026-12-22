import { InvalidMessage, MessageEncryptor } from "@blazetrails/activesupport/message-encryptor";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toH } from "@blazetrails/ruby-compat/array";
import { JSON } from "@blazetrails/ruby-compat/json";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Trails } from "@blazetrails/trailties";
import { InvitationDataTooLargeError } from "./devise-invitable.js";
import type { Invitation } from "./invitation.js";
import { DeviseInvitable } from "./namespaces.js";

type Data = Record<string, unknown>;

export interface Payload {
  invitationId: string;
  invitableType: string;
  rawToken: string;
  inviteKey: Data | null;
  invitationData: Data | null;
}

export class AcceptanceToken {
  static readonly CIPHER = "aes-256-gcm";
  static readonly MAX_INVITATION_DATA_BYTES = 1_024;
  static readonly PURPOSE = "devise_invitable.invitation";
  static readonly SALT = "devise_invitable encrypted invitation";

  static generate({
    invitation,
    rawToken,
    inviteKey,
    invitationData = null,
  }: {
    invitation: Invitation;
    rawToken: string;
    inviteKey: Data;
    invitationData?: unknown;
  }): string {
    invitationData = this.normalizeInvitationData(invitationData);
    return this.encryptor().encryptAndSign(
      {
        invitationId: rbObjAsString(invitation.id),
        invitableType: invitation.invitable_type,
        rawToken,
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- inviteKey may be a HashWithIndifferentAccess
        inviteKey: toH(inviteKey),
        invitationData,
      },
      { purpose: this.PURPOSE },
    );
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  static normalizeInvitationData(invitationData: unknown): Data {
    if (invitationData == null) return {};

    try {
      if (typeof invitationData !== "object") {
        throw new NoMethodError(`undefined method 'to_h' for ${rbInspect(invitationData)}`);
      }
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- invitationData may be a Hash
      const data = toH(invitationData as Data);
      const serializedData = JSON.generate(data);
      const bytesize = new TextEncoder().encode(serializedData).length;
      if (bytesize > this.MAX_INVITATION_DATA_BYTES) {
        throw new InvitationDataTooLargeError(
          `invitation_data exceeds ${this.MAX_INVITATION_DATA_BYTES} serialized bytes`,
        );
      }
      return data;
    } catch (error) {
      if (
        error instanceof NoMethodError ||
        error instanceof TypeError ||
        error instanceof JSON.GeneratorError
      ) {
        throw new ArgumentError("invitation_data must be a JSON-compatible hash");
      }
      throw error;
    }
  }

  static decode(token: string): Payload | null {
    try {
      const payload = this.encryptor().decryptAndVerify(token, { purpose: this.PURPOSE });
      return (payload as Payload | null | undefined) ?? null;
    } catch (error) {
      if (error instanceof InvalidMessage) return null;
      throw error;
    }
  }

  /** @internal */
  private static encryptor(): MessageEncryptor {
    const keyLength = MessageEncryptor.keyLen(this.CIPHER);
    const key = Trails.application!.keyGenerator().generateKey(this.SALT, keyLength);
    return new MessageEncryptor(key, null, { cipher: this.CIPHER, serializer: JSON });
  }
}

DeviseInvitable.AcceptanceToken = AcceptanceToken;
