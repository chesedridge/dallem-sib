import { connection } from "next/server";
import BarriersSection from "@/components/BarriersSection";
import DataSection from "@/components/DataSection";
import HeroSection from "@/components/HeroSection";
import MainPageAnalyticsEvents from "@/components/MainPageAnalyticsEvents";

import DisclaimerSection from "@/components/DisclaimerSection";
import FAQSection from "@/components/FAQSection";
import ProcedureSection from "@/components/ProcedureSection";
import StickyCtaBar from "@/components/StickyCtaBar";

export default async function Home() {
  // 첫 HTML부터 신청 링크에 source를 넣어 JS 로딩과 리퍼러에 의존하지 않는다.
  await connection();
  return (
    <main className="bg-bg-warm">
      <MainPageAnalyticsEvents />
      <HeroSection />
      <BarriersSection />
      <DataSection />

      <ProcedureSection />
      <FAQSection />
      <DisclaimerSection />
      <StickyCtaBar />
    </main>
  );
}
