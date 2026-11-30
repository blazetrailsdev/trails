export interface Post {
  id: number;
  title: string;
  status: "draft" | "published";
  publishedAt: string | null;
  author?: { name: string };
}
