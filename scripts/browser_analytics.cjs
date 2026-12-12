/* Serve the real production HTML and local JS in memory. Never hit a live provider. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(process.argv[2] || "_site");
const site = "https://xinhaidong.top";

async function test(browser, { origin = site, route = "/", privacy, prerender = false }) {
  const context = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce" });
  const page = await context.newPage();
  const requests = [], errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route("**/*", (request) => {
    const url = new URL(request.request().url());
    if (url.origin !== origin) {
      requests.push(url.hostname);
      return request.abort();
    }
    const file = path.resolve(root, "." + url.pathname, url.pathname.endsWith("/") ? "index.html" : "");
    if (file.startsWith(root + path.sep) && fs.existsSync(file))
      return request.fulfill({ path: file });
    return request.abort();
  });
  await page.addInitScript(({ privacy, prerender }) => {
    Object.defineProperty(navigator, "globalPrivacyControl", { value: privacy === "gpc" });
    Object.defineProperty(navigator, "doNotTrack", { value: privacy === "dnt" ? "1" : "0" });
    Object.defineProperty(document, "prerendering", { value: prerender, configurable: true });
  }, { privacy, prerender });
  await page.goto(origin + route + "?utm_source=lab&email=test%40example.com&utm_medium=invalid%40value#news");
  if (prerender) {
    assert.deepEqual(requests, []);
    await page.evaluate(() => {
      Object.defineProperty(document, "prerendering", { value: false });
      document.dispatchEvent(new Event("prerenderingchange"));
    });
  }
  if (origin !== site || privacy || route === "/404.html") {
    assert.deepEqual(requests, []);
    assert.equal(await page.evaluate(() => !!window.gtag || !!window._hmt), false);
  } else {
    await page.evaluate(async () => {
      const source = document.querySelector("script[data-google]");
      const copy = document.createElement("script");
      Object.assign(copy.dataset, source.dataset);
      copy.src = source.src;
      await new Promise((resolve, reject) => {
        copy.onload = resolve;
        copy.onerror = reject;
        setTimeout(() => reject(new Error("Duplicate loader did not finish")), 3000);
        document.head.appendChild(copy);
      });
      // Cancel only after the document-level handler ran to keep the test on this page.
      window.addEventListener("click", (event) => event.preventDefault());
      for (const selector of ['a[href="#news"]', "#seek .resource-badge img",
        "#project-pilotdeck .github-star-badge img", "a.lang-menu__option",
        "a[href^='mailto:']", ".paper-image-link"]) {
        document.querySelector(selector).click();
      }
    });
    await page.waitForLoadState("networkidle");
    assert.deepEqual(requests.sort(), [
      "busuanzi.ibruce.info", "hm.baidu.com", "www.googletagmanager.com",
    ]);
    const [google, baidu] = await page.evaluate(() => [
      window.dataLayer.map((entry) => Array.from(entry)), window._hmt,
    ]);
    assert.deepEqual(google.map((args) => args[0]), ["js", "config", "event", "event", "event", "event"]);
    assert.equal(google[1][2].page_location, site + route + "?utm_source=lab");
    assert.deepEqual(baidu.slice(0, 2), [
      ["_setAutoPageview", false], ["_trackPageview", route + "?utm_source=lab"],
    ]);
    const language = route === "/" ? "en" : "zh-CN";
    const expected = [
      ["section_select", "navigation", "news"],
      ["resource_open", "arxiv", "seek"],
      ["resource_open", "github", "project-pilotdeck"],
      ["language_switch", "language", route === "/" ? "zh-CN" : "en"],
    ];
    assert.deepEqual(google.slice(2), expected.map(([name, action, item]) => [
      "event", name, { site_language: language, action_type: action, item_id: item },
    ]));
    assert.deepEqual(baidu.slice(2), expected.map(([name, action, item]) => [
      "_trackEvent", name, action, language + "/" + item,
    ]));
    assert.equal(await page.locator("dialog").isVisible(), true, "Blocked providers must not break the UI");
  }
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    const cases = [
      {}, { route: "/zh_cn/" }, { prerender: true }, { route: "/404.html" },
      { privacy: "gpc" }, { privacy: "dnt" }, { origin: "http://127.0.0.1:4173" },
      { origin: "https://preview.pages.dev" }, { origin: "http://xinhaidong.top" },
    ];
    for (const options of cases) await test(browser, options);
    console.log("Analytics passed", cases.length, "offline scenarios");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
