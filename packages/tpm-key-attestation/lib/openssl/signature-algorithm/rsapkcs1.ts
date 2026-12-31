import { SignatureAlgorithm } from "../namespaces.js";
import { RSA } from "./rsa.js";

export class RSAPKCS1 extends RSA {}

SignatureAlgorithm.RSAPKCS1 = RSAPKCS1;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RSAPKCS1, null, "OpenSSL::SignatureAlgorithm::RSAPKCS1"]]);
