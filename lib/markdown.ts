import "server-only";
import { marked } from "marked";

/** Render message markdown safely: raw HTML is escaped, only markdown formatting renders. */
export function renderMarkdown(text: string) {
  return marked.parse(text.replace(/&/g, "&amp;").replace(/</g, "&lt;"), { async: false, gfm: true, breaks: true }) as string;
}
