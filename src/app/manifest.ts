import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Imputation — suivi du temps Jira",
    short_name: "Imputation",
    description: "Suivez votre temps par ticket et imputez vos journées Jira sans erreur.",
    id: "/",
    start_url: "/#track",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    categories: ["productivity", "business"],
    background_color: "#f6f6f8",
    theme_color: "#4f46e5",
    lang: "fr",
    shortcuts: [
      { name: "Suivi", short_name: "Suivi", url: "/#track", icons: [{ src: "/icons/192", sizes: "192x192" }] },
      { name: "Journée", short_name: "Journée", url: "/#day", icons: [{ src: "/icons/192", sizes: "192x192" }] },
      { name: "Imputer", short_name: "Imputer", url: "/#impute", icons: [{ src: "/icons/192", sizes: "192x192" }] },
    ],
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
