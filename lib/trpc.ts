import { createTRPCReact } from "@trpc/react-query";
import { httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "@/server/routers";
import { getApiBaseUrl } from "@/constants/oauth";
import * as Auth from "@/lib/_core/auth";

const TRPC_REQUEST_TIMEOUT_MS = 15000;

/**
 * tRPC React client for type-safe API calls.
 *
 * IMPORTANT (tRPC v11): The `transformer` must be inside `httpBatchLink`,
 * NOT at the root createClient level. This ensures client and server
 * use the same serialization format (superjson).
 */
export const trpc = createTRPCReact<AppRouter>();

function buildTrpcLinks() {
  return [
    httpBatchLink({
      url: `${getApiBaseUrl()}/api/trpc`,
      // tRPC v11: transformer MUST be inside httpBatchLink, not at root
      transformer: superjson,
      async headers() {
        const token = await Auth.getSessionToken();
        return token ? { Authorization: `Bearer ${token}` } : {};
      },
      // Custom fetch to include credentials for cookie-based auth
      async fetch(url, options) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => {
          controller.abort();
        }, TRPC_REQUEST_TIMEOUT_MS);

        const abortHandler = () => {
          controller.abort();
        };

        options?.signal?.addEventListener("abort", abortHandler);

        try {
          return await fetch(url, {
            ...options,
            credentials: "include",
            signal: controller.signal,
          });
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") {
            throw new Error(
              `API request timed out after ${TRPC_REQUEST_TIMEOUT_MS / 1000} seconds.`
            );
          }

          throw error;
        } finally {
          clearTimeout(timeoutId);
          options?.signal?.removeEventListener("abort", abortHandler);
        }
      },
    }),
  ];
}

/**
 * Single shared tRPC client for the app (required for background sync and root layout).
 */
export const trpcClient = trpc.createClient({
  links: buildTrpcLinks(),
});

/**
 * Creates the tRPC client with proper configuration.
 * Returns the shared singleton used across StudyFlow.
 */
export function createTRPCClient() {
  return trpcClient;
}
