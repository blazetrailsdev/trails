import { aryDelete } from "@blazetrails/ruby-compat/array";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { beforeEach, describe, expect, it } from "vitest";
import { Devise } from "../namespaces.js";
import { TwoFactorBackupable } from "../models/two-factor-backupable.js";

/** @noRailsEquivalent PERMANENT */
export interface TwoFactorBackupableSubject extends Pick<TwoFactorBackupable, "otp_backup_codes"> {
  generateOtpBackupCodesBang(): string[];
  invalidateOtpBackupCodeBang(code: string | null): Promise<boolean>;
}

interface SubjectClass {
  otpBackupCodeLength: number;
  otpNumberOfBackupCodes: number;
  pepper: string | null;
  stretches: number;
}

/** @noRailsEquivalent PERMANENT */
export function twoFactorBackupable(
  newSubject: () => TwoFactorBackupableSubject | Promise<TwoFactorBackupableSubject>,
): void {
  let subject: TwoFactorBackupableSubject;
  let subjectClass: SubjectClass;
  let plaintextCodes: string[];

  beforeEach(async () => {
    subject = await newSubject();
    subjectClass = subject.constructor as unknown as SubjectClass;
  });

  describe("required_fields", () => {
    it("has the attr_encrypted fields for otp_backup_codes", () => {
      expect(TwoFactorBackupable.requiredFields(subjectClass)).toEqual(["otp_backup_codes"]);
    });
  });

  describe("#generate_otp_backup_codes!", () => {
    describe("with no existing recovery codes", () => {
      beforeEach(() => {
        plaintextCodes = subject.generateOtpBackupCodesBang();
      });

      it("generates the correct number of new recovery codes", () => {
        expect((subject.otp_backup_codes as string[]).length).toEqual(
          subjectClass.otpNumberOfBackupCodes,
        );
      });

      it("generates recovery codes of the correct length", () => {
        plaintextCodes.forEach((code) => {
          expect(code.length).toEqual(subjectClass.otpBackupCodeLength * 2);
        });
      });

      it("generates distinct recovery codes", () => {
        expect([...new Set(plaintextCodes)]).toEqual(plaintextCodes);
      });

      it("stores the codes as BCrypt hashes", () => {
        (subject.otp_backup_codes as string[]).forEach((code) => {
          expect(code).toMatch(/^\$[0-9a-z]{2}\$[0-9]{2}\$[A-Za-z0-9./]{53}$/);
        });
      });
    });

    describe("with existing recovery codes", () => {
      const oldCodes = ["adam", "betty", "charles"];
      let oldCodesHashed: string[];

      beforeEach(() => {
        oldCodesHashed = oldCodes.map((x) => Devise.Encryptor!.digest(subjectClass, x));
        subject.otp_backup_codes = oldCodesHashed;
        plaintextCodes = subject.generateOtpBackupCodesBang();
      });

      it("invalidates the existing recovery codes", () => {
        expect(
          (subject.otp_backup_codes as string[]).filter((code) => oldCodesHashed.includes(code)),
        ).toMatchObject([]);
      });
    });
  });

  describe("#invalidate_otp_backup_code!", () => {
    describe("#invalidate_otp_backup_code!", () => {
      describe("with no backup codes", () => {
        it("does nothing", async () => {
          expect(await subject.invalidateOtpBackupCodeBang("foo")).toBe(false);
        });
      });

      describe("with an array of backup codes, newly generated", () => {
        beforeEach(() => {
          plaintextCodes = subject.generateOtpBackupCodesBang();
        });

        describe("given an invalid recovery code", () => {
          it("returns false", async () => {
            expect(await subject.invalidateOtpBackupCodeBang("password")).toBe(false);
          });
        });

        describe("given a valid recovery code", () => {
          it("returns true", async () => {
            for (const code of plaintextCodes) {
              expect(await subject.invalidateOtpBackupCodeBang(code)).toBe(true);
            }
          });

          it("invalidates that recovery code", async () => {
            const code = plaintextCodes[Math.floor(Math.random() * plaintextCodes.length)]!;

            await subject.invalidateOtpBackupCodeBang(code);
            expect(await subject.invalidateOtpBackupCodeBang(code)).toBe(false);
          });

          it("does not invalidate the other recovery codes", async () => {
            const code = plaintextCodes[Math.floor(Math.random() * plaintextCodes.length)]!;
            await subject.invalidateOtpBackupCodeBang(code);

            aryDelete(plaintextCodes, code);

            for (const code of plaintextCodes) {
              expect(await subject.invalidateOtpBackupCodeBang(code)).toBe(true);
            }
          });
        });
      });

      describe("with backup codes as a string", () => {
        beforeEach(() => {
          plaintextCodes = subject.generateOtpBackupCodesBang();

          try {
            subject.otp_backup_codes = JSON.stringify(subject.otp_backup_codes);
          } catch (error) {
            if ((error as Error).name !== "ActiveRecord::SerializationTypeMismatch") throw error;
          }
        });

        it("raises a meaningful error", async ({ skip }) => {
          skip(typeof subject.otp_backup_codes !== "string");
          await expect(subject.invalidateOtpBackupCodeBang("flork")).rejects.toThrow(TypeError);
        });
      });
    });
  });
}
