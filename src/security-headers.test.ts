/** @jest-environment node */
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { securityHeaders } from "../security-headers";

describe("기본 보안 헤더", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("Next.js 식별 헤더를 생성하지 않는다", () => {
    // App Hosting은 빌드 중 next.config.ts를 변환하므로 정적 import를 피한다.
    const { default: nextConfig } =
      jest.requireActual<{ default: import("next").NextConfig }>("../next.config");
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("설정을 생략하면 헤더를 추가하지 않는다", () => {
    const env = { ...process.env };
    delete env.DALLEM_SECURITY_HEADERS;
    jest.replaceProperty(process, "env", env);
    expect(securityHeaders()).toEqual([]);
  });

  it("신청 화면에 기본 헤더만 적용한다", async () => {
    jest.replaceProperty(process, "env", {
      ...process.env,
      DALLEM_SECURITY_HEADERS: "baseline",
    });
    const { headers } = await unstable_getResponseFromNextConfig({
      url: "/apply",
      nextConfig: { headers: async () => securityHeaders() },
    });
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Permissions-Policy")).toBe("usb=(), serial=(), hid=()");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.has("Content-Security-Policy")).toBe(false);
    expect(headers.has("Content-Security-Policy-Report-Only")).toBe(false);
    expect(headers.has("Strict-Transport-Security")).toBe(false);
  });
});
