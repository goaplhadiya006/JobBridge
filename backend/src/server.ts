import { env } from "./config/env";
import { connectDB, disconnectDB } from "./config/db";
import { createApp } from "./app";
import { dispatchDueApplicationReminders } from "./services/applicationReminders";
import { dispatchDueInterviewReminders } from "./services/interviewReminders";

async function main() {
  await connectDB();
  const app = createApp();
  const server = app.listen(env.PORT, "0.0.0.0", () => console.log(`JobBridge API listening on port ${env.PORT} (all network interfaces)`));
  let dispatching = false;
  const reminderTimer = setInterval(() => {
    if (dispatching) return;
    dispatching = true;
    void Promise.all([dispatchDueApplicationReminders(), dispatchDueInterviewReminders()]).catch((err) => console.error("Reminder dispatcher failed:", err instanceof Error ? err.message : err)).finally(() => { dispatching = false; });
  }, 60_000);
  reminderTimer.unref();

  const shutdown = async (signal: string) => {
    console.log(`${signal} received, shutting down`);
    clearInterval(reminderTimer);
    server.close(async () => { await disconnectDB(); process.exit(0); });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Failed to start server:", err instanceof Error ? err.message : err);
  process.exit(1);
});
