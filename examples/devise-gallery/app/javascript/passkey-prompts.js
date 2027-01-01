// What a form with a passkey button says when the browser's prompt fails. The words are in
// app/views/passkey-users/shared/_prompt-messages.html.tse, in the visitor's language.
// Import this before the gem's script, which reports an unsupported browser as it loads.

function say(element, reason) {
  const message = element.closest("form").querySelector("[data-passkey-prompt]");
  if (message) message.textContent = reason ? message.dataset[reason] : "";
  return message != null;
}

document.addEventListener("submit", ({ target }) => say(target));

document.addEventListener("webauthn:unsupported", ({ target }) => {
  say(target, "unsupported");
  for (const button of target.querySelectorAll("[type=submit]")) button.disabled = true;
});

document.addEventListener("webauthn:prompt:error", (event) => {
  const { error } = event.detail;
  const reasons = { NotAllowedError: "cancelled", InvalidStateError: "exists" };
  if (say(event.target, reasons[error.name] ?? "failed")) event.preventDefault();
  if (!(error.name in reasons)) console.warn(error);
});
