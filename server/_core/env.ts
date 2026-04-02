export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  /** Prefer ZAI_API_KEY; AI_API_KEY is an alias for deployment templates. */
  zaiApiKey: process.env.ZAI_API_KEY ?? process.env.AI_API_KEY ?? "",
  /** Default AI provider when not overridden per user (see aiService). */
  aiProvider: process.env.AI_PROVIDER ?? "zai",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
};
