import test from "node:test";
import assert from "node:assert/strict";
import { shouldRegisterServiceWorker } from "../src/platform/pwa/swRegistration.ts";

test("shouldRegisterServiceWorker returns false in development", () => {
  assert.equal(
    shouldRegisterServiceWorker({
      isProd: false,
      hasServiceWorker: true,
      hostname: "games.anilsuva.com",
    }),
    false
  );
});

test("shouldRegisterServiceWorker returns false when navigator.serviceWorker is missing", () => {
  assert.equal(
    shouldRegisterServiceWorker({
      isProd: true,
      hasServiceWorker: false,
      hostname: "games.anilsuva.com",
    }),
    false
  );
});

test("shouldRegisterServiceWorker returns false on local development hosts", () => {
  for (const hostname of ["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]", ""]) {
    assert.equal(
      shouldRegisterServiceWorker({
        isProd: true,
        hasServiceWorker: true,
        hostname,
      }),
      false,
      `Expected false for hostname '${hostname}'`
    );
  }
});

test("shouldRegisterServiceWorker returns true on production HTTPS hostnames", () => {
  assert.equal(
    shouldRegisterServiceWorker({
      isProd: true,
      hasServiceWorker: true,
      hostname: "games.anilsuva.com",
    }),
    true
  );
  assert.equal(
    shouldRegisterServiceWorker({
      isProd: true,
      hasServiceWorker: true,
      hostname: "omniplay.vercel.app",
    }),
    true
  );
});
