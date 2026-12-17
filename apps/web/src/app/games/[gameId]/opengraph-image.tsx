import { siteOrigin } from "@/platform/seo";
import { ImageResponse } from "next/og";
import { getAllAvailableGameIds, getGameMetadata } from "@/platform/registry";
import type { GameMetadata } from "@/platform/registry/types";

export const alt = "Play on OmniPlay";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";
export const dynamicParams = true;

export async function generateStaticParams() {
  return getAllAvailableGameIds().map((gameId) => ({ gameId }));
}

function getCategoryLabel(category: GameMetadata["category"]): string {
  switch (category) {
    case "board":
      return "BOARD & CARD";
    case "arcade":
      return "ARCADE";
    case "random-royale":
      return "PARTY & TOOLS";
  }
}

function getModePills(game: GameMetadata): string[] {
  const pills: string[] = [];

  if (game.supportedModes.includes("online-2p") || game.id === "uno-no-mercy") {
    pills.push("Online Multiplayer");
  }
  if (game.id === "uno-no-mercy") {
    pills.push("2–12 Players");
  }
  if (game.supportedModes.includes("pvp-bot")) {
    pills.push("vs Bot");
  }
  if (game.supportedModes.includes("local-2p")) {
    pills.push("1v1 Local");
  }
  if (game.id === "spin-wheel") {
    pills.push("Random Name Picker");
  }
  pills.push("No Download");

  return pills;
}

export default async function Image({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const { gameId } = await params;
  const game = getGameMetadata(gameId);

  const categoryLabel = game ? getCategoryLabel(game.category) : "OMNIPLAY";
  const title = game ? game.title : "OmniPlay Games";
  const description = game
    ? game.description
    : "Instant board, card & arcade games in your browser — zero installs.";
  const modePills = game
    ? getModePills(game)
    : ["Online Multiplayer", "vs Bot", "1v1 Local"];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "relative",
          backgroundColor: "#f7f6f2",
          color: "#1c1917",
          padding: "60px 72px",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          overflow: "hidden",
        }}
      >
        {/* Subtle warm orange and electric blue corner glow */}
        <div
          style={{
            position: "absolute",
            top: "-180px",
            left: "-120px",
            width: "540px",
            height: "540px",
            borderRadius: "9999px",
            backgroundImage:
              "radial-gradient(circle, rgba(224, 83, 10, 0.16) 0%, rgba(224, 83, 10, 0.04) 48%, transparent 72%)",
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: "-180px",
            right: "-120px",
            width: "560px",
            height: "560px",
            borderRadius: "9999px",
            backgroundImage:
              "radial-gradient(circle, rgba(37, 99, 235, 0.16) 0%, rgba(37, 99, 235, 0.04) 48%, transparent 72%)",
            display: "flex",
          }}
        />

        {/* Top Bar: Brand + Category Pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <div
                style={{
                  width: "20px",
                  height: "20px",
                  borderRadius: "9999px",
                  backgroundColor: "#e0530a",
                  display: "flex",
                }}
              />
              <div
                style={{
                  width: "20px",
                  height: "20px",
                  borderRadius: "9999px",
                  backgroundColor: "#2563eb",
                  display: "flex",
                }}
              />
            </div>
            <div
              style={{
                fontSize: "28px",
                fontWeight: 700,
                letterSpacing: "-0.025em",
                color: "#1c1917",
                display: "flex",
              }}
            >
              OmniPlay
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 22px",
              borderRadius: "9999px",
              backgroundColor: "#ffffff",
              border: "1px solid #e6e3dc",
              fontSize: "18px",
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: "#57534e",
            }}
          >
            {categoryLabel}
          </div>
        </div>

        {/* Centerpiece: Game Title + Description */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "1000px",
            position: "relative",
          }}
        >
          <div
            style={{
              fontSize: "78px",
              fontWeight: 800,
              lineHeight: 1.05,
              letterSpacing: "-0.035em",
              color: "#1c1917",
              display: "flex",
            }}
          >
            {title}
          </div>

          <div
            style={{
              fontSize: "28px",
              fontWeight: 500,
              lineHeight: 1.4,
              color: "#57534e",
              display: "flex",
            }}
          >
            {description}
          </div>
        </div>

        {/* Bottom Bar: Dynamic Mode Pills + Domain Mark */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            position: "relative",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            {modePills.map((pill) => {
              const isOnline = pill === "Online Multiplayer";
              const isUnoParty = pill === "2–12 Players";
              return (
                <div
                  key={pill}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "11px 22px",
                    borderRadius: "9999px",
                    backgroundColor: isOnline
                      ? "#1c1917"
                      : isUnoParty
                      ? "#fff7ed"
                      : "#ffffff",
                    color: isOnline
                      ? "#f7f6f2"
                      : isUnoParty
                      ? "#c2410c"
                      : "#1c1917",
                    border: isOnline
                      ? "1px solid #1c1917"
                      : isUnoParty
                      ? "1px solid #fed7aa"
                      : "1px solid #e6e3dc",
                    fontSize: "21px",
                    fontWeight: 600,
                  }}
                >
                  {isOnline && (
                    <div
                      style={{
                        width: "10px",
                        height: "10px",
                        borderRadius: "9999px",
                        backgroundColor: "#22c55e",
                        display: "flex",
                      }}
                    />
                  )}
                  <span>{pill}</span>
                </div>
              );
            })}
          </div>

          <div
            style={{
              fontSize: "20px",
              fontWeight: 600,
              color: "#78716c",
              display: "flex",
            }}
          >
            {new URL(siteOrigin).host}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
