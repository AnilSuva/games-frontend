import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getGameMetadata, getAllAvailableGameIds } from "@/platform/registry";
import { GameContainer } from "@/components/game-host/GameContainer";
import { SpinWheel } from "@/games/random-royale/spin-wheel";
import { gameMetadata, siteOrigin } from "@/platform/seo";

interface GamePageProps {
  params: Promise<{ gameId: string }>;
}

export const dynamicParams = true;

/**
 * Pre-generate static routes for all available games at build time.
 */
export async function generateStaticParams() {
  const gameIds = getAllAvailableGameIds();
  return gameIds.map((gameId) => ({ gameId }));
}

/**
 * Dynamic SEO metadata generated per game.
 */
export async function generateMetadata({ params }: GamePageProps): Promise<Metadata> {
  const { gameId } = await params;
  const game = getGameMetadata(gameId);

  if (!game) notFound();
  return gameMetadata(game);
}

export default async function GamePage({ params }: GamePageProps) {
  const { gameId } = await params;
  const game = getGameMetadata(gameId);

  if (!game) {
    notFound();
  }

  const isTool = game.id === "spin-wheel";
  const url = `${siteOrigin}/games/${game.id}`;
  const schema = {
    "@context": "https://schema.org",
    "@type": isTool ? "WebApplication" : "VideoGame",
    name: game.title,
    description: game.description,
    url,
    image: `${url}/opengraph-image`,
    isAccessibleForFree: true,
    applicationCategory: isTool ? "UtilitiesApplication" : "GameApplication",
    operatingSystem: "Web browser",
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }}
      />
      {isTool ? <SpinWheel /> : (
        <div className="active-game-page flex-1 flex min-h-0 flex-col w-full">
          <h1 className="sr-only">{game.title}</h1>
          <GameContainer game={game} />
        </div>
      )}
    </>
  );
}
