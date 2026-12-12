/* Only the deployed homepage may load the configured measurement providers. */
(function () {
  "use strict";

  const { origin, google, baidu } = document.currentScript.dataset;
  if (location.origin !== origin || navigator.globalPrivacyControl ||
      navigator.doNotTrack === "1" || window.doNotTrack === "1") return;

  function addScript(src) {
    const script = document.createElement("script");
    script.async = true;
    script.referrerPolicy = "origin";
    script.src = src;
    document.head.appendChild(script);
  }

  function track(name, action, item) {
    const language = document.documentElement.lang;
    if (google) {
      window.gtag("event", name, {
        site_language: language,
        action_type: action,
        item_id: item,
      });
    }
    if (baidu)
      window._hmt.push(["_trackEvent", name, action, language + "/" + item]);
  }

  function trackClick(event) {
    const link = event.target.closest("a");
    if (!link || event.defaultPrevented) return;
    // Use site-defined identifiers only. Never forward link text, mailto
    // addresses, outbound URLs, free-form fragments or query parameters.
    if (link.matches(".lang-menu__option")) {
      track("language_switch", "language", link.hreflang);
    } else if (link.matches(".masthead__menu-item a[href^='#']")) {
      track("section_select", "navigation", link.hash.slice(1));
    } else if (link.dataset.resource) {
      const card = link.closest(".paper-box");
      track("resource_open", link.dataset.resource, card ? card.id : link.dataset.project || "profile");
    }
  }

  function start() {
    if (document.documentElement.dataset.analyticsReady) return;
    document.documentElement.dataset.analyticsReady = "true";

    // Keep campaign attribution without forwarding arbitrary query parameters.
    const page = new URL(location.pathname, location.origin);
    const query = new URLSearchParams(location.search);
    for (const key of ["utm_source", "utm_medium", "utm_campaign"]) {
      const value = query.get(key);
      if (value && /^[a-z0-9_-]{1,64}$/i.test(value)) page.searchParams.set(key, value);
    }

    // Queue the initial page view before loading providers asynchronously.
    // Fragment navigation has its own event and never issues another page view here.
    if (google) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", google, {
        page_location: page.href,
        page_referrer: document.referrer ? new URL(document.referrer).origin : "",
        allow_ad_personalization_signals: false,
        allow_google_signals: false,
      });
      addScript("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(google));
    }
    if (baidu) {
      window._hmt = window._hmt || [];
      window._hmt.push(["_setAutoPageview", false]);
      window._hmt.push(["_trackPageview", page.pathname + page.search]);
      addScript("https://hm.baidu.com/hm.js?" + encodeURIComponent(baidu));
    }
    if (google || baidu) document.addEventListener("click", trackClick);
    if (document.getElementById("busuanzi_value_site_pv"))
      addScript("https://busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js");
  }

  if (document.prerendering)
    document.addEventListener("prerenderingchange", start, { once: true });
  else start();
})();
