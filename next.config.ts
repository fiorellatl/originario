import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@anthropic-ai/sdk"],
  // El núcleo (src/) usa imports ESM con extensión .js que apuntan a archivos .ts.
  webpack: (c) => {
    c.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return c;
  },
};

export default config;
