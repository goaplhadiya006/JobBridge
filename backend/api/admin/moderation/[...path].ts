
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createApp } from "../../../src/app";
import { connectDB } from "../../../src/config/db";

const app = createApp();

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  try {
    await connectDB();
    return app(req, res);
  } catch (error) {
    console.error("Vercel Moderation API error:", error);
    return res.status(503).json({
      success: false,
      message: "Service temporarily unavailable",
    });
  }
}
