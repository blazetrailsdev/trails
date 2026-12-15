import { Address, Message, type AddressList } from "@blazetrails/mail";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

declare module "@blazetrails/mail/message" {
  interface Message {
    fromAddress(): Address | null;
    replyToAddress(): Address | null;
    recipientsAddresses(): Address[];
    toAddresses(): Address[];
    ccAddresses(): Address[];
    bccAddresses(): Address[];
    xOriginalToAddresses(): Address[];
    xForwardedToAddresses(): Address[];
    /** @internal */
    addressList(obj: unknown): AddressList | null;
  }
}

export function fromAddress(this: Message): Address | null {
  return this.addressList(this.header().get("from"))?.addresses[0] ?? null;
}

export function replyToAddress(this: Message): Address | null {
  return this.addressList(this.header().get("reply_to"))?.addresses[0] ?? null;
}

export function recipientsAddresses(this: Message): Address[] {
  return [
    ...this.toAddresses(),
    ...this.ccAddresses(),
    ...this.bccAddresses(),
    ...this.xOriginalToAddresses(),
    ...this.xForwardedToAddresses(),
  ];
}

export function toAddresses(this: Message): Address[] {
  return rbFArray(this.addressList(this.header().get("to"))?.addresses) as Address[];
}

export function ccAddresses(this: Message): Address[] {
  return rbFArray(this.addressList(this.header().get("cc"))?.addresses) as Address[];
}

export function bccAddresses(this: Message): Address[] {
  return rbFArray(this.addressList(this.header().get("bcc"))?.addresses) as Address[];
}

export function xOriginalToAddresses(this: Message): Address[] {
  return rbFArray(this.header().get("x_original_to")).map(
    (header) => new Address(rbObjAsString(header)),
  );
}

export function xForwardedToAddresses(this: Message): Address[] {
  return rbFArray(this.header().get("x_forwarded_to")).map(
    (header) => new Address(rbObjAsString(header)),
  );
}

/** @internal */
function addressList(this: Message, obj: unknown): AddressList | null {
  if (rbObjRespondTo(obj, "element")) {
    return (obj as { element(): AddressList }).element();
  } else {
    return (obj as { addressList(): AddressList } | null)?.addressList() ?? null;
  }
}

Message.prototype.fromAddress = fromAddress;
Message.prototype.replyToAddress = replyToAddress;
Message.prototype.recipientsAddresses = recipientsAddresses;
Message.prototype.toAddresses = toAddresses;
Message.prototype.ccAddresses = ccAddresses;
Message.prototype.bccAddresses = bccAddresses;
Message.prototype.xOriginalToAddresses = xOriginalToAddresses;
Message.prototype.xForwardedToAddresses = xForwardedToAddresses;
Message.prototype.addressList = addressList;
rbClearMethodCache();
