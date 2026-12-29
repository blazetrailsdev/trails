import "@blazetrails/activerecord";
import { Message } from "@blazetrails/activerecord/encryption";
import { MessagePackMessageSerializer } from "@blazetrails/activerecord/encryption/message-pack-message-serializer";
import { seatEncryption } from "../../../msgpack/parity/surfaces.js";

const serializer = new MessagePackMessageSerializer();

seatEncryption(Message, {
  dump: (value) => serializer.dump(value as Message),
  load: (bytes) => serializer.load(bytes),
});
