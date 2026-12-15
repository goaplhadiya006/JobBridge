import mongoose from "mongoose";
import type { Query } from "mongoose";
import { performance } from "node:perf_hooks";
import { env } from "./env";
import { logSlowDatabase } from "../services/performanceDiagnostics";

mongoose.set("strictQuery", true);

const queryStart = new WeakMap<object, number>();
const aggregateStart = new WeakMap<object, number>();
const queryOperations = /^(count|countDocuments|distinct|estimatedDocumentCount|find|findOne|findOneAndDelete|findOneAndReplace|findOneAndUpdate|replaceOne|updateMany|updateOne|deleteMany|deleteOne)$/;

// Install before route modules compile their Mongoose models. Logs contain only collection,
// operation and duration; query filters and document values are never recorded.
mongoose.plugin((schema) => {
  schema.pre(queryOperations, function (this: Query<unknown, unknown>) {
    queryStart.set(this, performance.now());
  });

  schema.post(queryOperations, function (this: Query<unknown, unknown>) {
    const started = queryStart.get(this);
    if (started === undefined) return;

    queryStart.delete(this);

    logSlowDatabase({
      collection: this.model.collection.name,
      operation: (this as Query<unknown, unknown> & { op: string }).op,
      durationMs: Math.round(performance.now() - started),
    });
  });

  schema.pre("aggregate", function () {
    aggregateStart.set(this, performance.now());
  });

  schema.post("aggregate", function () {
    const started = aggregateStart.get(this);
    if (started === undefined) return;

    aggregateStart.delete(this);

    logSlowDatabase({
      collection: this.model().collection.name,
      operation: "aggregate",
      durationMs: Math.round(performance.now() - started),
    });
  });
});

let connectionPromise: Promise<typeof mongoose> | null = null;

export async function connectDB(): Promise<void> {
  if (mongoose.connection.readyState === 1) return;

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 8000,
        maxPoolSize: 10,
        minPoolSize: 0,
        maxIdleTimeMS: 60000,
      })
      .catch((error) => {
        connectionPromise = null;
        throw error;
      });
  }

  await connectionPromise;

  console.log(
    `MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`
  );
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
  connectionPromise = null;
}

/** 0 disconnected, 1 connected, 2 connecting, 3 disconnecting */
export const dbState = () => mongoose.connection.readyState;
