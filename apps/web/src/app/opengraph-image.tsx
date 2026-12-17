import { getAllGames } from "@/platform/registry";
import { siteOrigin } from "@/platform/seo";
import { ImageResponse } from "next/og";

export const alt = "OmniPlay — Free online games to play with friends";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const FEATURE_PILLS = [
  "Online Multiplayer",
  "Local 2-Player",
  "No Sign-Up",
  "Zero Ads",
] as const;

export default async function Image() {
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
          padding: "64px 72px",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          overflow: "hidden",
        }}
      >
        {/* Subtle ambient corner gradients matching OmniPlay orange & blue */}
        <div
          style={{
            position: "absolute",
            top: "-180px",
            left: "-140px",
            width: "560px",
            height: "560px",
            borderRadius: "9999px",
            backgroundImage:
              "radial-gradient(circle, rgba(224, 83, 10, 0.16) 0%, rgba(224, 83, 10, 0.04) 48%, transparent 72%)",
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: "-200px",
            right: "-140px",
            width: "600px",
            height: "600px",
            borderRadius: "9999px",
            backgroundImage:
              "radial-gradient(circle, rgba(37, 99, 235, 0.16) 0%, rgba(37, 99, 235, 0.04) 48%, transparent 72%)",
            display: "flex",
          }}
        />

        {/* Top Mark */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div
                style={{
                  width: "24px",
                  height: "24px",
                  borderRadius: "9999px",
                  backgroundColor: "#e0530a",
                  display: "flex",
                }}
              />
              <div
                style={{
                  width: "24px",
                  height: "24px",
                  borderRadius: "9999px",
                  backgroundColor: "#2563eb",
                  display: "flex",
                }}
              />
            </div>
            <div
              style={{
                fontSize: "34px",
                fontWeight: 800,
                letterSpacing: "-0.03em",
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
              fontSize: "20px",
              fontWeight: 600,
              color: "#57534e",
            }}
          >
            {new URL(siteOrigin).host}
          </div>
        </div>

        {/* Center Hero Copy */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "980px",
            position: "relative",
          }}
        >
          <div
            style={{
              fontSize: "76px",
              fontWeight: 800,
              lineHeight: 1.04,
              letterSpacing: "-0.035em",
              color: "#1c1917",
              display: "flex",
            }}
          >
            Challenge a friend.
          </div>
          <div
            style={{
              fontSize: "32px",
              fontWeight: 500,
              lineHeight: 1.35,
              color: "#57534e",
              display: "flex",
            }}
          >
            {getAllGames().length} free browser games. Share a link and play together.
          </div>
        </div>

        {/* Bottom Feature Pills */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "14px",
            flexWrap: "wrap",
            position: "relative",
          }}
        >
          {FEATURE_PILLS.map((label, idx) => (
            <div
              key={label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "12px 22px",
                borderRadius: "9999px",
                backgroundColor: idx === 0 ? "#1c1917" : "#ffffff",
                color: idx === 0 ? "#f7f6f2" : "#1c1917",
                border: idx === 0 ? "1px solid #1c1917" : "1px solid #e6e3dc",
                fontSize: "22px",
                fontWeight: 600,
              }}
            >
              {idx === 0 && (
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
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
