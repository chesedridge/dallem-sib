import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server.node";
import AnalyticsBootstrap from "./AnalyticsBootstrap";
import CtaButton from "./CtaButton";
import MainPageAnalyticsEvents from "./MainPageAnalyticsEvents";

jest.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
}));

const oldId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

beforeAll(() => {
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = "G-TEST";
  // Run the inline head script as the browser would, without loading external GA.
  const template = document.createElement("template");
  template.innerHTML = renderToStaticMarkup(<AnalyticsBootstrap />);
  const inline =
    template.content.querySelector<HTMLScriptElement>("#google-analytics")!;
  const script = document.createElement("script");
  script.dataset.measurementId = inline.dataset.measurementId;
  script.text = inline.text;
  document.head.append(script);
  script.remove();
});

afterAll(() => {
  if (oldId === undefined) delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  else process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = oldId;
});

beforeEach(() => {
  window.history.replaceState(null, "", "/?source=blind_modal");
  window.dataLayer = [];
});

function events() {
  return window.dataLayer?.map((entry) => Array.from(entry as IArguments));
}

it("includes the source and queues one click before hydration with no referrer", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <CtaButton>
      <span>신청</span>
    </CtaButton>,
  );
  document.body.append(container);
  try {
    const link = screen.getByRole("link");
    expect(document.referrer).toBe("");
    expect(link).toHaveAttribute("href", "/apply?source=blind_modal");
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(screen.getByText("신청"));
    expect(events()).toEqual([
      [
        "event",
        "main_page_button_click",
        expect.objectContaining({
          page_location: location.href,
          link_url: location.origin + "/apply?source=blind_modal",
        }),
      ],
    ]);
  } finally {
    container.remove();
  }
});

it("restarts scroll tracking and attributes clicks to the updated query", () => {
  const landing = () => (
    <>
      <MainPageAnalyticsEvents />
      <CtaButton>신청</CtaButton>
    </>
  );
  const view = render(landing());
  fireEvent(window, new Event("pagehide"));
  expect(events()).toHaveLength(1);
  window.dataLayer = [];
  window.history.pushState(null, "", "/?source=blind_dm");
  view.rerender(landing());
  const link = screen.getByRole("link");
  link.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(link);
  fireEvent(window, new Event("pagehide"));
  expect(events()).toEqual([
    [
      "event",
      "main_page_button_click",
      expect.objectContaining({
        page_location: location.href,
        link_url: location.origin + "/apply?source=blind_dm",
      }),
    ],
    [
      "event",
      "main_page_scroll_depth",
      expect.objectContaining({ page_location: location.href }),
    ],
  ]);
});
