import { api } from "./api.generated.ts";

export async function renderFeed(list: HTMLElement): Promise<void> {
  const { body: posts } = await api.feeds.show();

  for (const post of posts) {
    const item = document.createElement("li");
    item.textContent = post.title;
    list.append(item);
  }
}
