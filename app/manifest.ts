import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Parterre Ventures · The Studio",
    short_name: "The Studio",
    description: "Fleur's venture studio",
    start_url: "/",
    display: "standalone",
    background_color: "#FBFCFB",
    theme_color: "#2F6B67",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
