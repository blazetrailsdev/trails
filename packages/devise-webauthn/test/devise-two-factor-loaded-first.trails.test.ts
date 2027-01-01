import "@blazetrails/devise-two-factor";
import { describeCodesWithASecurityKey } from "./support/otp-accounts.js";

describeCodesWithASecurityKey("devise-two-factor loaded before devise-webauthn");
