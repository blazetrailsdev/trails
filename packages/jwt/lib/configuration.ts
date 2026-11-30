import { JWT as JWTSeat } from "./namespaces.js";
import { Container } from "./configuration/container.js";
import { DecodeConfiguration } from "./configuration/decode-configuration.js";

export const Configuration = {
  Container,
  DecodeConfiguration,

  configure(this: { configuration(): Container }, block: (configuration: Container) => void): void {
    block(this.configuration());
  },

  configuration(this: { _configuration?: Container }): Container {
    return (this._configuration ??= new Container());
  },
};

Object.defineProperty(Configuration, "name", { value: "JWT::Configuration", enumerable: false });

JWTSeat.Configuration = Configuration;
