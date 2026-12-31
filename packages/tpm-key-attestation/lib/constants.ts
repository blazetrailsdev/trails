import { constSet } from "@blazetrails/ruby-compat/include";
import { TPM } from "./namespaces.js";

export const GENERATED_VALUE = 0xff544347;
export const ST_ATTEST_CERTIFY = 0x8017;
export const ALG_RSA = 0x0001;
export const ALG_SHA1 = 0x0004;
export const ALG_SHA256 = 0x000b;
export const ALG_SHA384 = 0x000c;
export const ALG_SHA512 = 0x000d;
export const ALG_NULL = 0x0010;
export const ALG_RSASSA = 0x0014;
export const ALG_RSAPSS = 0x0016;
export const ALG_ECDSA = 0x0018;
export const ALG_ECC = 0x0023;
export const ECC_NIST_P256 = 0x0003;
export const ECC_NIST_P384 = 0x0004;
export const ECC_NIST_P521 = 0x0005;

export const VENDOR_IDS: Readonly<Record<string, string>> = Object.freeze({
  "id:414D4400": "AMD",
  "id:41544D4C": "Atmel",
  "id:4252434D": "Broadcom",
  "id:49424D00": "IBM",
  "id:49465800": "Infineon",
  "id:494E5443": "Intel",
  "id:4C454E00": "Lenovo",
  "id:4E534D20": "National Semiconductor",
  "id:4E545A00": "Nationz",
  "id:4E544300": "Nuvoton Technology",
  "id:51434F4D": "Qualcomm",
  "id:534D5343": "SMSC",
  "id:53544D20": "ST Microelectronics",
  "id:534D534E": "Samsung",
  "id:534E5300": "Sinosun",
  "id:54584E00": "Texas Instruments",
  "id:57454300": "Winbond",
  "id:524F4343": "Fuzhou Rockchip",
});

constSet(TPM, "GENERATED_VALUE", GENERATED_VALUE);
constSet(TPM, "ST_ATTEST_CERTIFY", ST_ATTEST_CERTIFY);
constSet(TPM, "ALG_RSA", ALG_RSA);
constSet(TPM, "ALG_SHA1", ALG_SHA1);
constSet(TPM, "ALG_SHA256", ALG_SHA256);
constSet(TPM, "ALG_SHA384", ALG_SHA384);
constSet(TPM, "ALG_SHA512", ALG_SHA512);
constSet(TPM, "ALG_NULL", ALG_NULL);
constSet(TPM, "ALG_RSASSA", ALG_RSASSA);
constSet(TPM, "ALG_RSAPSS", ALG_RSAPSS);
constSet(TPM, "ALG_ECDSA", ALG_ECDSA);
constSet(TPM, "ALG_ECC", ALG_ECC);
constSet(TPM, "ECC_NIST_P256", ECC_NIST_P256);
constSet(TPM, "ECC_NIST_P384", ECC_NIST_P384);
constSet(TPM, "ECC_NIST_P521", ECC_NIST_P521);
constSet(TPM, "VENDOR_IDS", VENDOR_IDS);
