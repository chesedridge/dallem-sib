"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { sourceFromSearch, UNTAGGED_SOURCE } from "@/lib/landing-source";

interface CtaButtonProps {
  href?: string;
  children: ReactNode;
}

export default function CtaButton({
  href = "/apply",
  children,
}: CtaButtonProps) {
  const source = sourceFromSearch(useSearchParams());
  const target =
    href === "/apply" && source !== UNTAGGED_SOURCE
      ? `/apply?source=${source}`
      : href;
  return (
    <Link
      href={target}
      data-main-page-cta="true"
      className="inline-flex min-h-[56px] items-center justify-center rounded-full bg-primary px-8 py-4 text-center text-[16px] font-bold tracking-[-0.02em] !text-white transition-all duration-300 hover:-translate-y-0.5 hover:bg-primary-strong md:min-h-[60px] md:px-10 md:text-[18px]"
    >
      {children}
    </Link>
  );
}
