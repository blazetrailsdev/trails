import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./abstract/id.js";
import * as m1 from "./cookie.js";
import * as m2 from "./encryptor.js";
import * as m3 from "./pool.js";

defineConstants([
  [() => m0, "ID", "Rack::Session::Abstract::ID"],
  [() => m0, "Persisted", "Rack::Session::Abstract::Persisted"],
  [() => m0, "PersistedSecure", "Rack::Session::Abstract::PersistedSecure"],
  [() => m0, "SecureSessionHash", "Rack::Session::Abstract::PersistedSecure::SecureSessionHash"],
  [() => m0, "SessionHash", "Rack::Session::Abstract::SessionHash"],
  [() => m1, "Cookie", "Rack::Session::Cookie"],
  [() => m1, "Cookie.Base64", "Rack::Session::Cookie::Base64"],
  [() => m1, "Cookie.Base64.JSON", "Rack::Session::Cookie::Base64::JSON"],
  [() => m1, "Cookie.Base64.Marshal", "Rack::Session::Cookie::Base64::Marshal"],
  [() => m1, "Cookie.Base64.ZipJSON", "Rack::Session::Cookie::Base64::ZipJSON"],
  [() => m1, "Cookie.Identity", "Rack::Session::Cookie::Identity"],
  [() => m1, "Cookie.Marshal", "Rack::Session::Cookie::Marshal"],
  [() => m1, "Cookie.SessionId", "Rack::Session::Cookie::SessionId"],
  [() => m2, "Encryptor", "Rack::Session::Encryptor"],
  [() => m2, "Encryptor.Error", "Rack::Session::Encryptor::Error"],
  [() => m2, "Encryptor.InvalidMessage", "Rack::Session::Encryptor::InvalidMessage"],
  [() => m2, "Encryptor.InvalidSignature", "Rack::Session::Encryptor::InvalidSignature"],
  [() => m2, "Encryptor.Serializable", "Rack::Session::Encryptor::Serializable"],
  [() => m2, "Encryptor.V1", "Rack::Session::Encryptor::V1"],
  [() => m2, "Encryptor.V2", "Rack::Session::Encryptor::V2"],
  [() => m3, "Pool", "Rack::Session::Pool"],
  [() => m0, "SessionId", "Rack::Session::SessionId"],
]);
