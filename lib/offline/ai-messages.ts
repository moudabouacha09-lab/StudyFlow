/** User-facing copy for AI / network failures (kept in one place for consistency). */
export const AI_OFFLINE_MESSAGE =
  "AI analysis unavailable — no internet connection.";

export const AI_SERVICE_UNAVAILABLE_MESSAGE =
  "AI service unavailable. Please check your internet connection or API key.";

export function isLikelyNetworkOrAiFailure(error: unknown): boolean {
  if (!error) {
    return false;
  }

  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : "";

  const lower = message.toLowerCase();
  return (
    lower.includes("network") ||
    lower.includes("fetch") ||
    lower.includes("internet") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("abort") ||
    lower.includes("failed to fetch") ||
    lower.includes("api key") ||
    lower.includes("unauthorized") ||
    lower.includes("401") ||
    lower.includes("403")
  );
}
