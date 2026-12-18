import { render, screen } from "@testing-library/react";
import { useSearchParams } from "next/navigation";
import { applicationSource } from "@/lib/landing-source";
import CtaButton from "./CtaButton";

jest.mock("next/navigation", () => ({ useSearchParams: jest.fn() }));

it.each([
  ["source=blind_modal&ref=test", "/apply?source=blind_modal"],
  ["a=1&source=BLIND_BANNER", "/apply?source=blind_banner"],
  ["source=blind_dm", "/apply?source=blind_dm"],
  ["source=custom-1", "/apply?source=custom-1"],
  ["utm_source=chatgpt.com", "/apply"],
  ["source=blind_dm&source=blind_modal", "/apply"],
  ["source=%3DA1", "/apply"],
  ["source=" + "a".repeat(51), "/apply"],
  ["", "/apply"],
])("passes only the source from %s to the application", (query, expected) => {
  jest
    .mocked(useSearchParams)
    .mockReturnValue(
      new URLSearchParams(query) as ReturnType<typeof useSearchParams>,
    );
  render(<CtaButton>신청</CtaButton>);
  expect(screen.getByRole("link")).toHaveAttribute("href", expected);
});

it("keeps the source in the application URL and only trusts a same-origin landing referrer", () => {
  const apply = new URL("https://sib.dallem.com/apply");
  const landing = "https://sib.dallem.com/?source=blind_modal";
  expect(applicationSource(apply, landing)).toBe("blind_modal");
  expect(
    applicationSource(apply, "https://example.com/?source=blind_modal"),
  ).toBe("미지정");
  expect(applicationSource(apply, "")).toBe("미지정");
  expect(applicationSource(new URL("?source=blind_dm", apply), landing)).toBe(
    "blind_dm",
  );
});
