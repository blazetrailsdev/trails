import { describe } from "vitest";
import "./test-helper.js";
import {
  twoFactorAuthenticatable,
  twoFactorBackupable,
} from "@blazetrails/devise-two-factor/spec-helpers";
import { useTransactionalTests } from "./orm/active-record.js";
import { User } from "./trails-app/app/models/user.js";

describe("the shared examples on a model with a backup-code column", () => {
  useTransactionalTests();

  twoFactorAuthenticatable(() => new User());
  twoFactorBackupable(() => new User());
});
