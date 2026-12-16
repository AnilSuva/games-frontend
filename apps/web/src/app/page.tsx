import { getAllRegisteredGames } from "@/platform/registry";
import { CatalogDashboard } from "@/components/catalog/CatalogDashboard";

export default function HomePage() {
  const games = getAllRegisteredGames();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-8 sm:pt-4 sm:pb-10 w-full flex-1">
      <CatalogDashboard games={games} />
    </div>
  );
}
