import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { TPM } from "./namespaces.js";

export const OpenSSLHelper = {
  name: "TPM::OpenSSLHelper",

  isRunningOpensslVersion35OrUp(): boolean {
    return String(OpenSSL.OPENSSL_LIBRARY_VERSION.match(/\d+\.\d+\.\d+/) ?? "") >= "3.5.0";
  },
};

TPM.OpenSSLHelper = OpenSSLHelper;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OpenSSLHelper, null, "TPM::OpenSSLHelper"]]);
