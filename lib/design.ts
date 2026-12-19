/** The Graphic designer's shared settings: what it makes, picture shapes and what pictures cost. */

export type DesignKind = "label" | "logo" | "social" | "mockup" | "packaging" | "other";

export const DESIGN_KINDS: Record<DesignKind, { label: string; hint: string; mode: "artwork" | "image"; size?: string }> = {
  label: { label: "Product label", hint: "Print-ready labels at the exact size of your bottle or jar.", mode: "artwork", size: "70 x 30 mm wrap label" },
  logo: { label: "Logo ideas", hint: "Logo and wordmark directions to react to.", mode: "artwork" },
  social: { label: "Social post graphic", hint: "Square posts, stories, announcements.", mode: "artwork", size: "square post" },
  mockup: { label: "Product mockup or photo", hint: "See the product in a real setting: on a shelf, in a hand, on the bottle.", mode: "image" },
  packaging: { label: "Packaging, sticker or swing tag", hint: "Boxes, stickers, tags, thank-you cards.", mode: "artwork" },
  other: { label: "Something else", hint: "Flyers, banners, mood images, anything visual.", mode: "artwork" },
};

export const IMAGE_SHAPES = [
  { key: "square", label: "Square", size: "1024x1024" },
  { key: "portrait", label: "Portrait", size: "1024x1536" },
  { key: "landscape", label: "Landscape", size: "1536x1024" },
] as const;

/**
 * OpenAI GPT Image 2.6 prices (US$ per million tokens), checked December 2026 at
 * https://developers.openai.com/api/docs/pricing. A medium-quality 1024 picture is about US$0.04 to 0.05.
 */
export const IMAGE_PRICE = { inputPerM: 5, outputPerM: 30, estimatePerImage: 0.05 };
/** Print-ready artwork is drawn by Claude Sonnet: roughly US$0.05 to 0.20 a set, depending on detail. */
export const ARTWORK_ESTIMATE = "about 5 to 20 US cents a set";

export function imageModel() {
  return process.env.IMAGE_MODEL || "gpt-image-2.6-flare";
}
