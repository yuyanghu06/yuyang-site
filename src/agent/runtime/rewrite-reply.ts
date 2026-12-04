import { DIALOGUE_LINK_PATTERN } from "../../components/dialogue/caption-text";

function preserveReplyLinks(draft: string, rewritten: string): string {
  const remainingLinks = new Map<string, string>();
  for (const [link, , url] of draft.matchAll(DIALOGUE_LINK_PATTERN)) {
    if (!remainingLinks.has(url)) remainingLinks.set(url, link);
  }
  const allowedUrls = new Set(remainingLinks.keys());
  const text = rewritten.replace(DIALOGUE_LINK_PATTERN, (link, label: string, url: string) => {
    if (!allowedUrls.has(url)) return label;
    remainingLinks.delete(url);
    return link;
  });
  return [text, ...remainingLinks.values()].join("\n\n");
}

export async function rewriteReply(text: string): Promise<string> {
  const endpoint = process.env.STYLE_REWRITER_URL;
  const token = process.env.STYLE_REWRITER_TOKEN;
  if (!endpoint || !token) throw new Error("The style rewriter is not configured.");

  const url = new URL("/rewrite", endpoint);
  const localDevelopment = process.env.NODE_ENV !== "production" && url.protocol === "http:"
    && url.hostname === "127.0.0.1";
  if (!localDevelopment && url.protocol !== "https:") {
    throw new Error("The style rewriter requires HTTPS.");
  }

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error("The style rewriter request failed.");

  const result: unknown = await response.json();
  if (typeof result !== "object" || result === null || !("text" in result)
    || typeof result.text !== "string" || !result.text.trim()) {
    throw new Error("The style rewriter returned an empty or invalid reply.");
  }
  return preserveReplyLinks(text, result.text);
}
