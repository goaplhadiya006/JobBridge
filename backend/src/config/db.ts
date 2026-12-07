import mongoose from "mongoose";
import { env } from "./env";

mongoose.set("strictQuery", true);

let connectionPromise: Promise<typeof mongoose> | null = null;

export async function connectDB(): Promise<void> {
  if (mongoose.connection.readyState === 1) return;

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 8000,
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
