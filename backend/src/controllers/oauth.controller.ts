import crypto, { type JsonWebKey as CryptoJsonWebKey } from "node:crypto";
import bcrypt from "bcrypt";
import type { Request, Response } from "express";
import { env } from "../config/env";
import { User } from "../models/User";
import { logActivity } from "../services/activity";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { signToken } from "../utils/jwt";

type Provider = "google" | "github";
type OAuthConfig = { clientId: string; clientSecret: string };
const oauthCookie = (provider: Provider) => `jobbridge_oauth_${provider}`;
const callbackBase = env.OAUTH_CALLBACK_BASE.replace(/\/$/, "");
const callbackUrl = (provider: Provider) => `${callbackBase}/${provider}/callback`;
const clientUrl = () => env.CLIENT_URL.split(",")[0].trim().replace(/\/$/, "");
const providerConfig = (provider: Provider): OAuthConfig | null => {
  const clientId = provider === "google" ? env.GOOGLE_CLIENT_ID : env.GITHUB_CLIENT_ID;
  const clientSecret = provider === "google" ? env.GOOGLE_CLIENT_SECRET : env.GITHUB_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
};
const isProvider = (value: string): value is Provider => value === "google" || value === "github";
const randomToken = () => crypto.randomBytes(32).toString("base64url");
const cookiePath = (provider: Provider) => `${new URL(callbackBase).pathname}/${provider}`;
const cookieOptions = (provider: Provider) => ({
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: cookiePath(provider),
  maxAge: 10 * 60 * 1000,
});
const readCookie = (req: Request, name: string) => {
  const cookie = req.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : undefined;
};
const safeEqual = (left: string | undefined, right: string | undefined) => {
  if (!left || !right) return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const loginError = (code: string) => `${clientUrl()}/login?oauthError=${encodeURIComponent(code)}`;
const callbackSuccess = (token: string) => {
  const url = new URL("/oauth/callback", clientUrl());
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
};

export const start = asyncHandler(async (req, res) => {
  const provider = req.params.provider;
  if (!isProvider(provider)) return res.redirect(loginError("unsupported_provider"));
  const config = providerConfig(provider);
  if (!config) return res.redirect(loginError(`${provider}_not_configured`));

  const state = randomToken();
  const nonce = randomToken();
  res.cookie(oauthCookie(provider), `${state}.${nonce}`, cookieOptions(provider));
  const url = new URL(provider === "google" ? "https://accounts.google.com/o/oauth2/v2/auth" : "https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", callbackUrl(provider));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  url.searchParams.set("scope", provider === "google" ? "openid email profile" : "read:user user:email");
  if (provider === "google") {
    url.searchParams.set("nonce", nonce);
    url.searchParams.set("prompt", "select_account");
  }
  res.redirect(url.toString());
});

type GoogleClaims = {
  iss?: string; aud?: string | string[]; sub?: string; exp?: number; iat?: number;
  nonce?: string; email?: string; email_verified?: boolean; name?: string;
};
type GoogleJsonWebKey = CryptoJsonWebKey & { kid?: string };
let googleKeys: { keys: GoogleJsonWebKey[]; expiresAt: number } | undefined;

async function verifyGoogleIdToken(idToken: string, config: OAuthConfig, expectedNonce: string): Promise<GoogleClaims> {
  const [headerPart, payloadPart, signaturePart] = idToken.split(".");
  if (!headerPart || !payloadPart || !signaturePart) throw new Error("Malformed Google ID token");
  const header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8")) as { alg?: string; kid?: string };
  const claims = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8")) as GoogleClaims;
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported Google ID token signature");

  if (!googleKeys || googleKeys.expiresAt < Date.now()) {
    const response = await fetch("https://www.googleapis.com/oauth2/v3/certs");
    if (!response.ok) throw new Error("Could not load Google signing keys");
    const body = await response.json() as { keys?: GoogleJsonWebKey[] };
    if (!body.keys?.length) throw new Error("Google signing keys are missing");
    const maxAge = Number(response.headers.get("cache-control")?.match(/max-age=(\d+)/)?.[1] ?? 300);
    googleKeys = { keys: body.keys, expiresAt: Date.now() + Math.min(maxAge, 3600) * 1000 };
  }

  const jwk = googleKeys.keys.find((key) => key.kid === header.kid);
  if (!jwk) throw new Error("Google signing key not found");
  const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const signingInput = Buffer.from(`${headerPart}.${payloadPart}`);
  const signature = Buffer.from(signaturePart, "base64url");
  if (!crypto.verify("RSA-SHA256", signingInput, publicKey, signature)) throw new Error("Invalid Google ID token signature");

  const audience = Array.isArray(claims.aud) ? claims.aud.includes(config.clientId) : claims.aud === config.clientId;
  if (!audience || !["https://accounts.google.com", "accounts.google.com"].includes(claims.iss ?? "") ||
      !claims.sub || !claims.exp || claims.exp <= Date.now() / 1000 || !claims.iat || claims.iat > Date.now() / 1000 + 60 ||
      !safeEqual(claims.nonce, expectedNonce) || !claims.email || claims.email_verified !== true) {
    throw new Error("Google ID token claims failed validation");
  }
  return claims;
}

async function googleIdentity(code: string, config: OAuthConfig, nonce: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: callbackUrl("google"), grant_type: "authorization_code" }),
  });
  if (!response.ok) throw new Error("Google token exchange failed");
  const body = await response.json() as { id_token?: string };
  if (!body.id_token) throw new Error("Google did not return an ID token");
  const claims = await verifyGoogleIdToken(body.id_token, config, nonce);
  return { id: claims.sub!, email: claims.email!.toLowerCase(), name: claims.name?.trim() || claims.email!.split("@")[0] };
}

async function githubIdentity(code: string, config: OAuthConfig) {
  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: callbackUrl("github") }),
  });
  if (!tokenResponse.ok) throw new Error("GitHub token exchange failed");
  const tokenBody = await tokenResponse.json() as { access_token?: string; error?: string };
  if (!tokenBody.access_token) throw new Error(tokenBody.error || "GitHub did not return an access token");

  const headers = { accept: "application/vnd.github+json", authorization: `Bearer ${tokenBody.access_token}`, "x-github-api-version": "2022-11-28", "user-agent": "JobBridge" };
  const [userResponse, emailsResponse] = await Promise.all([
    fetch("https://api.github.com/user", { headers }),
    fetch("https://api.github.com/user/emails", { headers }),
  ]);
  if (!userResponse.ok || !emailsResponse.ok) throw new Error("GitHub profile lookup failed");
  const user = await userResponse.json() as { id?: number; name?: string | null; login?: string };
  const emails = await emailsResponse.json() as { email: string; primary: boolean; verified: boolean }[];
  const email = emails.find((entry) => entry.primary && entry.verified)?.email;
  if (!user.id || !email) throw new Error("GitHub account has no verified primary email");
  return { id: String(user.id), email: email.toLowerCase(), name: user.name?.trim() || user.login || email.split("@")[0] };
}

async function signInWithProvider(provider: Provider, identity: { id: string; email: string; name: string }) {
  let user = await User.findOne({ authProviders: { $elemMatch: { provider, providerId: identity.id } } });
  if (!user) {
    user = await User.findOne({ email: identity.email });
    if (!user) {
      const passwordHash = await bcrypt.hash(crypto.randomBytes(48).toString("base64url"), env.NODE_ENV === "test" ? 4 : 12);
      try {
        user = await User.create({ name: identity.name.slice(0, 80), email: identity.email, passwordHash, role: "job_seeker", emailVerified: true, authProviders: [{ provider, providerId: identity.id }] });
        await logActivity(user, "user_registered", `${user.name} registered as a job seeker`, { type: "user", id: user._id });
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
        user = await User.findOne({ email: identity.email });
        if (!user) throw error;
      }
    }
    if (!user.authProviders.some((entry) => entry.provider === provider && entry.providerId === identity.id)) {
      user.authProviders.push({ provider, providerId: identity.id });
    }
  }
  if (user.isBlocked) throw ApiError.forbidden("This account has been blocked. Please contact support.");
  // Both OAuth identity adapters accept only provider-verified email addresses.
  user.emailVerified = true;
  user.emailVerificationTokenHash = undefined;
  user.emailVerificationExpiresAt = undefined;
  user.emailVerificationConsumedAt = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  await logActivity(user, "user_login", `${user.name} logged in with ${provider}`, { type: "user", id: user._id });
  return signToken(user);
}

export const callback = asyncHandler(async (req: Request, res: Response) => {
  const providerParam = req.params.provider;
  if (!isProvider(providerParam)) return res.redirect(loginError("unsupported_provider"));
  const provider = providerParam;
  const config = providerConfig(provider);
  const rawCookie = readCookie(req, oauthCookie(provider));
  res.clearCookie(oauthCookie(provider), { ...cookieOptions(provider), maxAge: undefined });
  if (!config) return res.redirect(loginError(`${provider}_not_configured`));

  const [expectedState, nonce] = rawCookie?.split(".") ?? [];
  const state = typeof req.query.state === "string" ? req.query.state : undefined;
  if (!safeEqual(expectedState, state) || !nonce) return res.redirect(loginError("state_mismatch"));
  if (typeof req.query.error === "string") return res.redirect(loginError("cancelled"));
  const code = typeof req.query.code === "string" ? req.query.code : undefined;
  if (!code) return res.redirect(loginError("provider_error"));

  try {
    const identity = provider === "google" ? await googleIdentity(code, config, nonce) : await githubIdentity(code, config);
    const token = await signInWithProvider(provider, identity);
    return res.redirect(callbackSuccess(token));
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 403) return res.redirect(loginError("blocked"));
    console.error(`${provider} OAuth callback failed:`, error);
    return res.redirect(loginError("provider_error"));
  }
});
