import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  poweredByHeader: false,
  // Trace from the app folder itself (the repo root folder name contains spaces, which Vercel rejects in function names).
  outputFileTracingRoot: path.resolve(process.cwd()),
  reactStrictMode: true,
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer"],
  typescript: { ignoreBuildErrors: false },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};
export default config;
