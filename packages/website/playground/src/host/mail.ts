export type Mail = { url: string; subject: string; guest: boolean };

/**
 * Opens a message the app sent in a new tab. One the browser blocks, or one a
 * share guest's request sent, is listed in the notice instead. `noopener` would
 * make `window.open` answer `null` for a tab that did open.
 */
export function openMail(notice: HTMLElement, { url, subject, guest }: Mail): void {
  if (!guest && window.open(url, "_blank") !== null) return;
  if (!notice.childElementCount) {
    const dismiss = document.createElement("button");
    dismiss.textContent = "Dismiss";
    dismiss.onclick = () => notice.replaceChildren();
    notice.append(document.createElement("ul"), dismiss);
  }
  const item = document.createElement("li");
  const text = document.createElement("span");
  text.textContent = `Email sent: ${subject || "(no subject)"}`;
  const open = document.createElement("button");
  open.textContent = "Open";
  open.onclick = () => {
    if (window.open(url, "_blank") === null) return;
    item.remove();
    if (!notice.querySelector("li")) notice.replaceChildren();
  };
  item.append(text, open);
  notice.querySelector("ul")!.append(item);
}
