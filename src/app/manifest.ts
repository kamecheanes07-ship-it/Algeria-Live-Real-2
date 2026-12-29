import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Algeria Open World — The Living Algeria",
    short_name: "Algeria OW",
    start_url: "/",
    display: "fullscreen",
    background_color: "#06130f",
    theme_color: "#0f5d46",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
