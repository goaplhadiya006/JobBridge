
import axios from "axios";
import type { AxiosAdapter, AxiosResponse } from "axios";

export const TOKEN_KEY = "jobbridge_token";

export const getToken = (): string | null => {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export const setToken = (token: string | null, remember = true): void => {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  } catch {
    // Local storage may be unavailable.
  }
};

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
if (!configuredApiUrl) {
  throw new Error("VITE_API_URL must be set to the JobBridge API base URL.");
}
let parsedApiUrl: URL;
try {
  parsedApiUrl = new URL(configuredApiUrl);
} catch {
  throw new Error("VITE_API_URL must be an absolute API URL, such as https://api.example.com/api.");
}
if (import.meta.env.PROD && parsedApiUrl.protocol !== "https:") {
  throw new Error("VITE_API_URL must use HTTPS in production builds.");
}
const apiHostname = parsedApiUrl.hostname.toLowerCase();
const apiOctets = apiHostname.split(".").map(Number);
const privateApiIpv4 = apiOctets.length === 4 && apiOctets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) && (
  apiOctets[0] === 10 || apiOctets[0] === 127 || (apiOctets[0] === 192 && apiOctets[1] === 168) ||
  (apiOctets[0] === 172 && apiOctets[1] >= 16 && apiOctets[1] <= 31) ||
  (apiOctets[0] === 169 && apiOctets[1] === 254)
);
if (import.meta.env.PROD && (
  ["localhost", "127.0.0.1", "::1"].includes(apiHostname) || apiHostname.endsWith(".localhost") || apiHostname.endsWith(".local") || privateApiIpv4
)) {
  throw new Error("VITE_API_URL must use a public API hostname in production builds.");
}

export const api = axios.create({
  baseURL: configuredApiUrl,
  timeout: 20000,
});

// React StrictMode replays effects in development. Share identical concurrent GETs
// so a remount (or two consumers mounting together) only reaches the network once.
const baseAdapter = axios.getAdapter(api.defaults.adapter);
const inFlightGets = new Map<string, Promise<AxiosResponse>>();
const deduplicatingAdapter: AxiosAdapter = (config) => {
  if (config.method?.toLowerCase() !== "get" || config.signal || config.cancelToken || config.onDownloadProgress || config.onUploadProgress) {
    return baseAdapter(config);
  }

  const key = [
    api.getUri(config),
    config.headers.get("Authorization") ?? "",
    config.headers.get("Accept") ?? "",
    config.responseType ?? "",
    config.timeout ?? "",
    config.withCredentials ?? "",
  ].join("|");
  let request = inFlightGets.get(key);
  if (!request) {
    request = Promise.resolve(baseAdapter(config));
    inFlightGets.set(key, request);
    const clear = () => { if (inFlightGets.get(key) === request) inFlightGets.delete(key); };
    void request.then(clear, clear);
  }

  // Each caller gets its own response wrapper/config while sharing the network result.
  return request.then((response) => ({ ...response, config }));
};
api.defaults.adapter = deduplicatingAdapter;

api.interceptors.request.use((config) => {
  const token = getToken()?.trim();

  if (token) {
    config.headers.set("Authorization", `Bearer ${token}`);
  } else {
    config.headers.delete("Authorization");
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      getToken() &&
      !error.config?.url?.includes("/auth/login")
    ) {
      setToken(null);
      window.dispatchEvent(new Event("auth:expired"));
    }

    return Promise.reject(error);
  }
);

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return "Can't reach the server. Check that the backend is running.";
    }

    const data = error.response.data as {
      message?: string;
      errors?: { message: string }[];
    };

    return (
      data?.errors?.[0]?.message ??
      data?.message ??
      `Request failed (${error.response.status}).`
    );
  }

  return error instanceof Error
    ? error.message
    : "Something went wrong.";
}
