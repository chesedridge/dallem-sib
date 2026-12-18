// 클릭은 React가 준비되기 전에 발생할 수 있다. 문서당 한 번만 등록하고
// GA 스크립트를 받는 중에는 dataLayer에 이벤트를 쌓는다.
const bootstrap = `
  window.dataLayer = window.dataLayer || [];
  function gtag(){window.dataLayer.push(arguments);}
  gtag("js", new Date());
  gtag("config", document.currentScript.dataset.measurementId, {
    page_location: location.href
  });
  document.addEventListener("click", function(event) {
    if (location.pathname !== "/" || !(event.target instanceof Element)) return;
    var link = event.target.closest("a[data-main-page-cta='true']");
    if (!link) return;
    gtag("event", "main_page_button_click", {
      button_text: link.textContent.trim(),
      link_url: link.href,
      page_location: location.href,
      page_path: "/",
      transport_type: "beacon"
    });
  }, true);
`;

export default function AnalyticsBootstrap() {
  const id = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  if (!id) return null;
  return (
    <>
      <script
        id="google-analytics"
        data-measurement-id={id}
        dangerouslySetInnerHTML={{ __html: bootstrap }}
      />
      <script async src={`https://www.googletagmanager.com/gtag/js?id=${id}`} />
    </>
  );
}
