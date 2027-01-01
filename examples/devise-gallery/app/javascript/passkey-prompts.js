function say(element, reason) {
  const message = element.closest("form").querySelector("[data-passkey-prompt]");
  if (message) message.textContent = reason ? message.dataset[reason] : "";
  return message != null;
}

document.addEventListener("submit", ({ target }) => say(target));

document.addEventListener("webauthn:unsupported", ({ target }) => {
  say(target, globalThis.isSecureContext ? "unsupported" : "insecure");
  for (const button of target.querySelectorAll("[type=submit]")) button.disabled = true;
});

document.addEventListener("webauthn:prompt:error", (event) => {
  const { error } = event.detail;
  const reasons = {
    NotAllowedError: "cancelled",
    InvalidStateError: "exists",
    SecurityError: "insecure",
  };
  if (say(event.target, reasons[error.name] ?? "failed")) event.preventDefault();
  if (!(error.name in reasons)) console.warn(error);
});
