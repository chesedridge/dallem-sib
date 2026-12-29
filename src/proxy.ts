import { parse, stringify } from "node:querystring";
import { NextResponse, type NextRequest } from "next/server";

// Next 설정의 리디렉션에서 누락되는 응답 헤더를 유지한다.
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.toLowerCase() !== "/test") {
    return NextResponse.next();
  }
  const destination = request.nextUrl.clone();
  destination.pathname = "/apply";
  // 기존 redirects()가 사용하던 중복 키 처리와 공백 인코딩을 유지한다.
  destination.search = stringify(parse(destination.search.slice(1)));
  return NextResponse.redirect(destination, 308);
}

export const config = { matcher: "/([tT][eE][sS][tT])" };
