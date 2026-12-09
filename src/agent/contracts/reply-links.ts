export interface ReplyLink {
  start: number;
  end: number;
  raw: string;
  label: string;
  href: string;
}

function findDestinationEnd(text: string, start: number) {
  let depth = 0;
  let brackets = 0;
  let end = start;
  for (; end < text.length; end += 1) {
    const character = text[end];
    if (/[\s<>"`\\]/.test(character)) break;
    if (character === "(") depth += 1;
    if (character === ")") {
      if (depth === 0) break;
      depth -= 1;
    }
    if (character === "[") brackets += 1;
    if (character === "]") {
      if (brackets === 0) break;
      brackets -= 1;
    }
  }
  return end;
}

function isHttpUrl(href: string) {
  if (/[\s\p{Cc}]/u.test(href)) return false;
  try {
    const url = new URL(href);
    return Boolean(url.hostname) && (url.protocol === "https:" || url.protocol === "http:");
  } catch {
    return false;
  }
}

function findAngleDestination(text: string, start: number) {
  const end = text.indexOf(">", start);
  if (end < 0) return null;
  const href = text.slice(start, end);
  return href.includes("<") ? null : { href, end: end + 1 };
}

function findMarkdownDestination(text: string, start: number) {
  const bareEnd = findDestinationEnd(text, start);
  const destination = text[start - 1] === "<"
    ? findAngleDestination(text, start)
    : { href: text.slice(start, bareEnd), end: bareEnd };
  if (!destination) return null;
  const { href, end: trailerStart } = destination;
  const trailer = /^(?:\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?\s*\)/.exec(text.slice(trailerStart));
  return trailer ? { href, end: trailerStart + trailer[0].length } : null;
}

function findBareDestination(text: string, start: number, wrapper: string | undefined) {
  const end = findDestinationEnd(text, start);
  const body = text.slice(start, end).replace(/[.,!?;:'’”]+$/, "");
  if (wrapper && !body.endsWith(wrapper)) return null;
  const trailingMarker = body.match(/(?:\*+|_+|~~)$/)?.[0];
  if (!wrapper && trailingMarker) {
    const lineStart = text.lastIndexOf("\n", start - 1) + 1;
    if (text.slice(lineStart, start).includes(trailingMarker[0])) return null;
  }
  const href = wrapper ? body.slice(0, -wrapper.length) : body;
  return { href, end: start + body.length };
}

export function findReplyLinks(text: string): ReplyLink[] {
  const starts = /\[([^\]\r\n]+)\]\(\s*<?(?=https?:\/\/)|(<|\*{1,3}|_{1,3}|~~)?https?:\/\//gi;
  const links: ReplyLink[] = [];
  for (let match = starts.exec(text); match; match = starts.exec(text)) {
    const start = match.index;
    const label = match[1];
    const wrapper = match[2];
    if (!label && (!wrapper || wrapper.startsWith("_")) && start > 0 && /[\w@+.-]/.test(text[start - 1])) continue;

    const destination = label
      ? findMarkdownDestination(text, starts.lastIndex)
      : wrapper === "<"
        ? findAngleDestination(text, start + 1)
        : findBareDestination(text, start + (wrapper?.length ?? 0), wrapper);
    if (!destination || !isHttpUrl(destination.href)) {
      // A recognized Markdown opener with unclear syntax must not be linked as a bare URL.
      if (destination) starts.lastIndex = destination.end;
      else if (label) starts.lastIndex += 1;
      continue;
    }
    const { href, end } = destination;
    links.push({ start, end, raw: text.slice(start, end), label: label ?? href, href });
    starts.lastIndex = end;
  }
  return links;
}

export function mapReplyLinks(text: string, format: (link: ReplyLink, index: number) => string) {
  let cursor = 0;
  const segments = findReplyLinks(text).map((link, index) => {
    const segment = text.slice(cursor, link.start) + format(link, index);
    cursor = link.end;
    return segment;
  });
  return segments.join("") + text.slice(cursor);
}

// Link-shaped text the renderer does not recognize should keep its original draft.
const LINK_SYNTAX = /(?:\b[\w+.-]+:\/\/|\bhttps?:|\bmailto:|\bwww\.|\]\s*\(|<\s*$)/i;
const HAS_PROSE = /\p{L}/u;

export async function rewriteProsePreservingLinks(
  original: string,
  rewriteParts: (prose: string[]) => Promise<readonly string[] | null>,
): Promise<string> {
  const links = findReplyLinks(original);
  const gaps = links.map((link, index) => original.slice(links[index - 1]?.end ?? 0, link.start));
  gaps.push(original.slice(links.at(-1)?.end ?? 0));
  if (gaps.some((gap) => LINK_SYNTAX.test(gap))) return original;
  const prose = gaps.filter((gap) => HAS_PROSE.test(gap)).map((gap) => gap.trim());
  if (!prose.length) return original;

  let rewritten: readonly string[] | null;
  try {
    rewritten = await rewriteParts(prose);
  } catch {
    return original;
  }
  if (!Array.isArray(rewritten) || rewritten.length !== prose.length || rewritten.some((part) => (
    typeof part !== "string" || !part.trim() || LINK_SYNTAX.test(part)
  ))) return original;

  let proseIndex = 0;
  const replacements = rewritten.map((part) => part.trim());
  const candidate = gaps.map((gap, index) => {
    const link = links[index]?.raw ?? "";
    if (!HAS_PROSE.test(gap)) return gap + link;
    const leading = gap.length - gap.trimStart().length;
    const trailing = gap.trimEnd().length;
    return gap.slice(0, leading) + replacements[proseIndex++] + gap.slice(trailing) + link;
  }).join("");

  const candidateLinks = findReplyLinks(candidate);
  const exactLinks = candidateLinks.length === links.length && candidateLinks.every((link, index) => link.raw === links[index].raw);
  return exactLinks ? candidate : original;
}
