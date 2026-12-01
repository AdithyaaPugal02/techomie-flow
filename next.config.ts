import type { NextConfig } from "next";
import path from "node:path";
import webpack from "webpack";

process.env.NODE_OPTIONS = process.env.NODE_OPTIONS || "--max-old-space-size=4096 --max-semi-space-size=32";

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: { ignoreBuildErrors: true },
  serverExternalPackages: ["postgres", "node:sqlite"],
  allowedDevOrigins: ["localhost", "127.0.0.1", "192.168.0.103"],
  webpack(config) {
    config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^cloudflare:workers$/, path.resolve(process.cwd(), "lib/runtime-env.ts")));
    return config;
  },
};

export default nextConfig;
