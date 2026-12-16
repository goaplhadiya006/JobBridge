export const E2E_MONGO_URI = "mongodb://127.0.0.1:27017/jobbridge_test";

export type FixtureEnvironment = Pick<NodeJS.ProcessEnv, "NODE_ENV" | "MONGODB_URI" | "MONGODB_URI_TEST">;

export interface SafeFixtureTarget {
  uri: typeof E2E_MONGO_URI;
  host: "127.0.0.1";
  port: 27017;
  database: "jobbridge_test";
}

/** Validate the entire target before a connector can be invoked. Never echo the rejected value. */
export function validateE2EFixtureTarget(env: FixtureEnvironment): SafeFixtureTarget {
  if (env.NODE_ENV !== "test") throw new Error("E2E fixtures require NODE_ENV=test.");
  if (env.MONGODB_URI_TEST !== undefined) throw new Error("Unexpected secondary MongoDB configuration.");
  if (!env.MONGODB_URI) throw new Error("MONGODB_URI is required for local E2E fixtures.");
  if (env.MONGODB_URI !== E2E_MONGO_URI) throw new Error("MongoDB target is not the exact approved local E2E database.");

  // Parsing is deliberately redundant with the exact-string allowlist: it documents and
  // independently enforces each required connection property before any I/O can occur.
  let parsed: URL;
  try {
    parsed = new URL(env.MONGODB_URI);
  } catch {
    throw new Error("MongoDB target is invalid.");
  }
  if (
    parsed.protocol !== "mongodb:" ||
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "27017" ||
    parsed.pathname !== "/jobbridge_test" ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.search !== "" ||
    parsed.hash !== ""
  ) {
    throw new Error("MongoDB target is not the exact approved local E2E database.");
  }

  return { uri: E2E_MONGO_URI, host: "127.0.0.1", port: 27017, database: "jobbridge_test" };
}

/** This wrapper is injectable so tests can prove rejected configs never reach a DB connector. */
export async function connectOnlyAfterValidation<T>(
  env: FixtureEnvironment,
  connector: (uri: string) => Promise<T>,
): Promise<T> {
  const target = validateE2EFixtureTarget(env);
  return connector(target.uri);
}
