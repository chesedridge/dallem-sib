export function securityHeaders() {
  if (process.env.DALLEM_SECURITY_HEADERS !== "baseline") return [];
  const headers = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Permissions-Policy", value: "usb=(), serial=(), hid=()" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  ];
  return [{ source: "/:path*", headers }];
}
