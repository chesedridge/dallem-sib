import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    if (process.env.DALLEM_SECURITY_HEADERS !== "baseline") return [];
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Permissions-Policy", value: "usb=(), serial=(), hid=()" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ];
    return [{ source: "/:path*", headers }];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.imweb.me",
        pathname: "/thumbnail/**",
      },
    ],
  },
};

export default nextConfig;
