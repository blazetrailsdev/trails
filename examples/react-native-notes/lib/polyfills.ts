import { getRandomBytes } from "expo-crypto";
import { cryptoAdapterConfig, registerCryptoAdapter } from "@blazetrails/ruby-compat";

registerCryptoAdapter("react-native", { randomBytes: getRandomBytes });
cryptoAdapterConfig.adapter = "react-native";
