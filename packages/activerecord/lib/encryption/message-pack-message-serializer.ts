import "../constants.message-pack-message-serializer.generated.js";
import { MessagePack } from "@blazetrails/activesupport/message-pack";
import { isPlainObject } from "@blazetrails/activesupport";
import type { Bytes } from "@blazetrails/ruby-compat/fs-adapter";
import { Hash, transformValues } from "@blazetrails/ruby-compat/hash";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Message } from "./message.js";
import { Properties } from "./properties.js";
import { Decryption, ForbiddenClass } from "./errors.js";
import type { MessageSerializerLike } from "./message-serializer.js";

export class MessagePackMessageSerializer implements MessageSerializerLike {
  dump(message: Message): Bytes {
    if (!(message instanceof Message)) {
      throw new ForbiddenClass();
    }
    return MessagePack.dump(this.messageToHash(message));
  }

  load(serializedContent: string | Bytes): Message {
    try {
      const data = MessagePack.load(serializedContent);
      return this.hashToMessage(data, 1);
    } catch (e) {
      if (e instanceof RuntimeError) throw new Decryption();
      throw e;
    }
  }

  isBinary(): boolean {
    return true;
  }

  /** @internal */
  private messageToHash(message: Message): Record<string, unknown> {
    return {
      p: message.payload,
      h: this.headersToHash(message.headers),
    };
  }

  /** @internal */
  private headersToHash(headers: Properties): Hash<string | symbol, unknown> {
    return transformValues(headers.toH(), (value) =>
      value instanceof Message ? this.messageToHash(value) : value,
    );
  }

  /** @internal */
  private hashToMessage(data: unknown, level: number): Message {
    this.validateMessageDataFormat(data, level);
    return new Message({
      payload: data["p"] as string,
      headers: this.parseProperties(
        data["h"] as Hash<string | symbol, unknown> | Record<string, unknown> | null,
        level,
      ),
    });
  }

  /** @internal */
  private validateMessageDataFormat(
    data: unknown,
    level: number,
  ): asserts data is Record<string, unknown> {
    if (level > 2) {
      throw new Decryption("More than one level of hash nesting in headers is not supported");
    }

    if (!(isPlainObject(data) && "p" in data)) {
      throw new Decryption("Invalid data format: hash without payload");
    }
  }

  /** @internal */
  private parseProperties(
    headers: Hash<string | symbol, unknown> | Record<string, unknown> | null | undefined,
    level: number,
  ): Properties {
    const properties = new Properties();
    for (const [key, value] of headers instanceof Hash ? headers : Object.entries(headers ?? {})) {
      properties.set(key, isPlainObject(value) ? this.hashToMessage(value, level + 1) : value);
    }
    return properties;
  }
}
