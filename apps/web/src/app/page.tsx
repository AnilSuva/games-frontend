import { getAllRegisteredGames } from "@/platform/registry";
import { CatalogDashboard } from "@/components/catalog/CatalogDashboard";
import { pageMetadata } from "@/platform/seo";

export const metadata = pageMetadata(
  "/",
  "OmniPlay – Free Online Games to Play with Friends",
  "Play board, card and arcade games in your browser. Invite friends with a room link, share one device or challenge a bot. No sign-up, downloads or ads."
);

export default function HomePage() {
  const games = getAllRegisteredGames();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-8 sm:pt-4 sm:pb-10 w-full flex-1">
      <CatalogDashboard games={games} />
    </div>
  );
}
