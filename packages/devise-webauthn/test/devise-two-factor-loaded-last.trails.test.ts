import "@blazetrails/devise-webauthn";
import { describeCodesWithASecurityKey } from "./support/otp-accounts.js";

describeCodesWithASecurityKey("devise-two-factor loaded after devise-webauthn");
