export function vapidOptions(): { subject: string; publicKey: string; privateKey: string } {
  return {
    subject: "mailto:sender@example.com",
    publicKey: vapidPublicKey(),
    privateKey: vapidPrivateKey(),
  };
}

export function vapidPublicKey(): string {
  return "BB37UCyc8LLX4PNQSe-04vSFvpUWGrENubUaslVFM_l5TxcGVMY0C3RXPeUJAQHKYlcOM2P4vTYmkoo0VZGZTM4=";
}

export function vapidPrivateKey(): string {
  return "OPrw1Sum3gRoL4-DXfSCC266r-qfFSRZrnj8MgIhRHg=";
}
