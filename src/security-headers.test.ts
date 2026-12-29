/** @jest-environment node */
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import nextConfig from "../next.config";

describe("기본 보안 헤더", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("설정을 생략하면 헤더를 추가하지 않는다", async () => {
    const env = { ...process.env };
    delete env.DALLEM_SECURITY_HEADERS;
    jest.replaceProperty(process, "env", env);
    expect(await nextConfig.headers?.()).toEqual([]);
  });

  it("신청 화면에 기본 헤더만 적용한다", async () => {
    jest.replaceProperty(process, "env", {
      ...process.env,
      DALLEM_SECURITY_HEADERS: "baseline",
    });
    const { headers } = await unstable_getResponseFromNextConfig({
      url: "/apply",
      nextConfig,
    });
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Permissions-Policy")).toBe("usb=(), serial=(), hid=()");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.has("Content-Security-Policy")).toBe(false);
    expect(headers.has("Content-Security-Policy-Report-Only")).toBe(false);
    expect(headers.has("Strict-Transport-Security")).toBe(false);
  });
});
