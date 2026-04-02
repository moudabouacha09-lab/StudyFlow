import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { getLocalDevUser } from "../db";
import { ENV } from "./env";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    const hasOAuthConfig = Boolean(
      (process.env.EXPO_PUBLIC_APP_ID ?? ENV.appId) &&
      process.env.EXPO_PUBLIC_OAUTH_PORTAL_URL &&
      ENV.oAuthServerUrl &&
      ENV.cookieSecret
    );

    if (!ENV.isProduction && !hasOAuthConfig) {
      user = getLocalDevUser();
    } else {
      // Authentication is optional for public procedures.
      user = null;
    }
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
