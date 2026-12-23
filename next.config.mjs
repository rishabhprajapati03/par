const config = {
  poweredByHeader: false,
  devIndicators: false,
  experimental: { cpus: 2 },
  // Development only. Recompiling an evicted route reloads pages mid-call.
  onDemandEntries: { maxInactiveAge: 24 * 60 * 60 * 1000 },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=()",
          },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
};
export default config;
