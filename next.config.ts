import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  rewrites: async () => [
    { source: "/.well-known/oauth-authorization-server/:path*", destination: "/api/oauth/server-metadata" },
    { source: "/.well-known/oauth-protected-resource/:path*", destination: "/api/oauth/resource-metadata" },
  ],
  headers: async () =>
    // Approving or disconnecting an app must not be possible from inside someone else's frame.
    ["/oauth/:path*", "/app/connections"].map((source) => ({
      source,
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    })),
};

export default nextConfig;
