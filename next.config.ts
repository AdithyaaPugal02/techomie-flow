import type { NextConfig } from "next";
import path from "node:path";

process.env.NODE_OPTIONS = process.env.NODE_OPTIONS || "--max-old-space-size=4096 --max-semi-space-size=32";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["postgres", "node:sqlite"],
  allowedDevOrigins: ["localhost", "127.0.0.1", "192.168.0.103"],
  // Product image folders carry no supplier names. These keep image paths
  // saved before the rename (and older dealer copies) working.
  async rewrites() {
    return [
      { source: "/products/:dir(phlipton|cat-a)/:num(\\d+)-pn-:mid(.+)-pn-:rest", destination: "/products/cat-a/:num-:mid-:rest" },
      { source: "/products/:dir(phlipton|cat-a)/:num(\\d+)-pn-:rest", destination: "/products/cat-a/:num-:rest" },
      { source: "/products/:dir(phlipton|cat-a)/pn-:rest", destination: "/products/cat-a/:rest" },
      { source: "/products/phlipton/:file*", destination: "/products/cat-a/:file*" },
      { source: "/products/varni/:file*", destination: "/products/noviq/:file*" },
      { source: "/products/cat-b/:file*", destination: "/products/noviq/:file*" },
    ];
  },
  webpack(config, { webpack }) {
    config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^cloudflare:workers$/, path.resolve(process.cwd(), "lib/runtime-env.ts")));
    return config;
  },
};

export default nextConfig;
