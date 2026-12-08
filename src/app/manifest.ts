import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Da Ace Cribs Logs",
    short_name: "Da Ace Logs",
    description:
      "Internal daily realtor activity logging, inspection tracking, and management platform for Da Ace Cribs.",
    start_url: "/",
    display: "standalone",
    background_color: "#041511",
    theme_color: "#059669",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
