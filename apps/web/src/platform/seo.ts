import type { Metadata } from "next";
import type { GameMetadata } from "./registry/types";

export const siteOrigin = new URL(
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://games.anilsuva.com"
).origin;

export function pageMetadata(path: string, title: string, description: string): Metadata {
  const url = new URL(path, siteOrigin).href;
  // Next adds the route's opengraph-image to both Open Graph and Twitter.
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { url, title, description, siteName: "OmniPlay", type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export function gameMetadata(game: GameMetadata): Metadata {
  let title = `Play ${game.title} Online with Friends`;
  if (game.id === "spin-wheel") title = "Spin Wheel – Free Random Name Picker";
  else if (!game.supportedModes.includes("online-2p")) title = `${game.title} – Local Two-Player Game`;
  else if (game.id === "typing-race") title = "Typing Race – Race a Friend Online or Test Your WPM";
  else if (game.id === "uno-no-mercy") title = "Play UNO No Mercy Online with 2–12 Players";
  return pageMetadata(`/games/${game.id}`, `${title} | OmniPlay`, game.description);
}
