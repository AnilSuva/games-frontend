import type { FastifyInstance, FastifyReply } from "fastify";
import { isOriginAllowed } from "../security/origin.js";
import { config } from "../config/env.js";

export interface HealthResponse {
  status: "ok";
  service: "omniplay-server";
}

/**
 * Applies CORS + cache headers to /health responses when the requesting
 * origin is allowed by the existing allowlist (or in non-production envs).
 * Echoes the request origin back rather than wildcarding, keeping the
 * response cacheable-safe with `Cache-Control: no-store` and `Vary: Origin`.
 */
function applyHealthCorsHeaders(origin: string | undefined, reply: FastifyReply) {
  if (!origin) return;
  const allowMissing = config.nodeEnv !== "production";
  const allowed = isOriginAllowed(origin, config.allowedOrigins, allowMissing);
  if (!allowed) return;
  reply.header("Access-Control-Allow-Origin", origin);
  reply.header("Vary", "Origin");
  reply.header("Cache-Control", "no-store");
}

export async function registerHealthRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get("/health", async (_req, reply) => {
    const origin = _req.headers.origin;
    applyHealthCorsHeaders(origin, reply);
    return reply.status(200).send({
      status: "ok",
      service: "omniplay-server",
    });
  });

  // CORS preflight for /health so browser fetch with credentials/origin
  // from the web app clears the preflight check before the actual GET.
  fastify.options("/health", async (_req, reply) => {
    const origin = _req.headers.origin;
    applyHealthCorsHeaders(origin, reply);
    return reply.status(204).send();
  });
}
