/** @jest-environment node */
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { config, proxy } from "./proxy";

it.each(["/test", "/TEST", "/Test"])("이전 설문 주소 %s는 기존 쿼리와 308을 유지한다", (path) => {
  const url = "https://example.test" + path + "?tag=x&tag=y&text=a+b&next=%2Felsewhere";
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(true);
  const response = proxy(new NextRequest(url));
  expect(response.status).toBe(308);
  expect(response.headers.get("location")).toBe(
    "https://example.test/apply?tag=x&tag=y&text=a%20b&next=%2Felsewhere",
  );
});

it.each(["/apply", "/test/new", "/post", "/api/survey-results"])(
  "다른 경로 %s는 이동시키지 않는다",
  (path) => {
    const url = "https://example.test" + path;
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false);
    expect(proxy(new NextRequest(url)).headers.has("location")).toBe(false);
  },
);
