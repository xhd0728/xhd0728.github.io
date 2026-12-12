/* Keyboard navigation, history, short viewports and native feature fallbacks. */
const { chromium, webkit, firefox } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const assert = require("node:assert/strict"),
  fs = require("fs");
const chrome = process.env.CHROMIUM_EXECUTABLE;
const baseUrl = process.env.SITE_URL || "http://127.0.0.1:4173";
assert(
  ["127.0.0.1", "localhost", "[::1]"].includes(new URL(baseUrl).hostname),
  "Use a local preview",
);
const reportDir =
  process.env.REPORT_DIR ||
  fs.mkdtempSync(
    require("path").join(require("os").tmpdir(), "homepage-compat-"),
  );
fs.mkdirSync(reportDir, { recursive: true });
const results = [];
async function run(name) {
  const browser = await { chromium, webkit, firefox }[name].launch(
    name === "chromium" && chrome ? { executablePath: chrome } : {},
  );
  try {
    for (const route of ["/", "/zh_cn/"])
      for (const size of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
        { width: 1366, height: 640 },
        { width: 844, height: 390 },
      ]) {
        const context = await browser.newContext({
          viewport: size,
          reducedMotion: "reduce",
        });
        const p = await context.newPage(),
          errors = [];
        p.on("pageerror", (e) => errors.push(e.message));
        await p.goto(baseUrl + route);
        await p.evaluate(() => document.fonts.ready);
        await p.keyboard.press("Tab");
        assert.equal(
          await p
            .locator(".skip-link")
            .evaluate((e) => e === document.activeElement),
          true,
        );
        await p.keyboard.press("Enter");
        await p.waitForURL("**#main-content");
        assert.equal(new URL(p.url()).pathname, route);
        assert.equal(
          await p
            .locator("#main-content")
            .evaluate((e) => e === document.activeElement),
          true,
        );
        const menu = p.locator(".greedy-nav__toggle"),
          lang = p.locator(".lang-menu__trigger");
        if (await menu.isVisible()) {
          await menu.focus();
          await p.keyboard.press("ArrowDown");
          assert.equal(await menu.getAttribute("aria-expanded"), "true");
          assert.equal(
            await p
              .locator(".hidden-links a")
              .first()
              .evaluate((e) => e === document.activeElement),
            true,
          );
          await p.keyboard.press("End");
          assert.equal(
            await p
              .locator(".hidden-links a")
              .last()
              .evaluate((e) => e === document.activeElement),
            true,
          );
          await p.keyboard.press("Escape");
          assert.equal(await menu.getAttribute("aria-expanded"), "false");
          await menu.click();
          await lang.click();
          assert.equal(await menu.getAttribute("aria-expanded"), "false");
          assert.equal(await lang.getAttribute("aria-expanded"), "true");
          await menu.click();
          assert.equal(await lang.getAttribute("aria-expanded"), "false");
          await p.keyboard.press("Escape");
        }
        for (const section of ["publications", "media-mentions"]) {
          const link = p.locator(
            '.masthead__menu-item:not(.masthead__menu-home-item) a[href$="#' +
              section +
              '"]',
          );
          if (!(await link.isVisible())) await menu.click();
          await link.click();
          await p.waitForURL("**#" + section);
          await p.waitForFunction(
            (id) =>
              document.querySelector(
                '.masthead__menu-item a[aria-current="location"]',
              )?.hash ===
              "#" + id,
            section,
          );
          const geometry = await p.locator("#" + section).evaluate((e) => ({
            heading: e.nextElementSibling.getBoundingClientRect().top,
            header: document.querySelector(".masthead").getBoundingClientRect()
              .bottom,
          }));
          assert(
            geometry.heading >= geometry.header - 2,
            JSON.stringify(geometry),
          );
          assert.equal(new URL(p.url()).pathname, route);
        }
        await p.goBack();
        await p.waitForURL("**#publications");
        assert.equal(new URL(p.url()).pathname, route);
        const picture = p.locator(
          '.paper-image-link[href="/images/paper/t2mem.webp"]',
        );
        await picture.click();
        await p.waitForFunction(
          () =>
            document.querySelector(".lightbox-img").complete &&
            document.querySelector(".lightbox-img").naturalWidth > 0,
        );
        // Decoded pixels alone do not prove the dialog has painted in WebKit.
        const previewGeometry = await p
          .locator("dialog")
          .evaluate(async (dialog) => {
            await dialog.querySelector("img").decode();
            await Promise.all(dialog.getAnimations().map((a) => a.finished));
            await new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
            return [
              ...dialog.querySelectorAll(
                ".lightbox-img, .lightbox-close, .lightbox-caption",
              ),
            ].map((e) => {
              const r = e.getBoundingClientRect();
              return {
                className: e.className,
                visible:
                  r.width > 0 &&
                  r.height > 0 &&
                  r.top >= 0 &&
                  r.left >= 0 &&
                  r.bottom <= innerHeight + 1 &&
                  r.right <= innerWidth + 1,
              };
            });
          });
        assert(
          previewGeometry.every((e) => e.visible),
          JSON.stringify(previewGeometry),
        );
        if (size.width === 390)
          await p.screenshot({
            path: `${reportDir}/preview-${name}-${route === "/" ? "en" : "zh"}.png`,
          });
        assert.equal(
          await p.locator(".lightbox-caption a").getAttribute("href"),
          baseUrl + "/images/paper/t2mem.webp",
        );
        assert.equal(await p.locator(".lightbox-status").isVisible(), false);
        await p.keyboard.press("Escape");
        await p.waitForFunction(() => !document.querySelector("dialog").open);
        assert.equal(
          await picture.evaluate((e) => e === document.activeElement),
          true,
        );
        if (size.height < 761 && size.width >= 925)
          assert.equal(
            await p
              .locator(".sidebar")
              .evaluate((e) => getComputedStyle(e).position),
            "static",
          );
        assert.equal(
          await p.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
        );
        assert.deepEqual(errors, []);
        results.push({ engine: name, route, viewport: size, status: "pass" });
        await context.close();
      }
    // A reader can scroll independently of a stale URL fragment. Exercise real
    // cross-language navigations, including a news deep link and browser history.
    for (const route of ["/", "/zh_cn/"]) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        reducedMotion: "reduce",
      });
      const p = await context.newPage();
      p.setDefaultTimeout(8000);
      const other = route === "/" ? "/zh_cn/" : "/";
      const lang = p.locator(".lang-menu__trigger");
      const option = p.locator("a.lang-menu__option");
      const menu = p.locator(".greedy-nav__toggle");
      const errors = [];
      p.on("pageerror", (error) => errors.push(error.message));
      await p.goto(baseUrl + route + "?from=test#news");
      await p.evaluate(() => document.fonts.ready);
      await p.locator('.page__content a[href="#seek"]').click();
      await p.waitForURL(baseUrl + route + "?from=test#seek");
      await lang.click();
      assert.equal(await option.getAttribute("href"), other + "#seek");
      await option.click();
      await p.waitForURL(baseUrl + other + "#seek");
      await p.waitForFunction(() => {
        const card = document.getElementById("seek").getBoundingClientRect();
        return card.top >= document.querySelector(".masthead").getBoundingClientRect().bottom - 2 &&
          card.top < innerHeight / 2;
      });
      await p.goBack();
      await p.waitForURL(baseUrl + route + "?from=test#seek");
      for (const id of ["projects", "project-pilotdeck", "publications", "metamem"]) {
        await p.locator("#" + id).evaluate((el) => el.scrollIntoView());
        await lang.click();
        assert.equal(await option.getAttribute("href"), other + "#" + id);
        assert.equal(new URL(p.url()).hash, "#seek", "Scrolling should not push history entries");
        await p.keyboard.press("Escape");
      }
      await p.evaluate(() => {
        document.querySelector(".lang-menu__trigger").click();
        document.body.click();
      });
      await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await lang.getAttribute("aria-expanded"), "false");
      assert.equal(await option.isVisible(), false);

      // Keyboard focus follows a moved item instead of falling back to the body.
      await menu.focus();
      await p.keyboard.press("ArrowDown");
      const focused = await p.evaluate(() => document.activeElement.hash);
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.waitForFunction(() => document.querySelector(".greedy-nav__toggle").hidden);
      assert.equal(await p.evaluate(() => document.activeElement.hash), focused);
      await p.setViewportSize({ width: 320, height: 760 });
      await p.waitForFunction(() => !document.querySelector(".greedy-nav__toggle").hidden);
      assert.equal(await menu.evaluate((el) => document.activeElement === el), true);
      await p.keyboard.press("Enter");
      assert.equal(await p.locator(".hidden-links a").first().evaluate((el) => el === document.activeElement), true);
      await p.keyboard.press("Escape");
      await p.evaluate(() => window.scrollTo(0, 0));
      await lang.click();
      assert.equal(await option.getAttribute("href"), other);
      assert.deepEqual(errors, []);
      await context.close();
      results.push({ engine: name, route, scenario: "language, deep links and resize", status: "pass" });
    }
    // A missing image should leave an exit and a working next preview.
    {
      const context = await browser.newContext({
        viewport: { width: 320, height: 568 },
        reducedMotion: "reduce",
      });
      const p = await context.newPage();
      const errors = [];
      p.on("pageerror", (error) => errors.push(error.message));
      p.setDefaultTimeout(8000);
      await p.goto(baseUrl + "/404.html");
      const recovery = p.locator(".missing-page__links");
      assert.equal(await recovery.locator("a").first().getAttribute("href"), "/");
      await recovery.locator('[lang="zh-CN"]').click();
      await p.waitForURL(baseUrl + "/zh_cn/");
      await p.evaluate(() => document.fonts.ready);
      const top = p.locator("#back-to-top");
      await p.evaluate(() => scrollTo(0, 1200));
      await p.waitForFunction(() => scrollY > 1100);
      await top.waitFor({ state: "hidden" });
      await p.evaluate(() => scrollBy(0, -200));
      await top.waitFor({ state: "visible" });
      await p.route("**/images/paper/t2mem.webp", (route) => route.abort());
      const failed = p.locator("#t2mem .paper-image-link");
      await failed.click();
      await p.locator(".lightbox-status").filter({ hasText: "暂时无法加载" }).waitFor();
      assert.equal(await p.locator(".lightbox-img").isVisible(), false);
      assert.equal(await p.locator(".lightbox-caption a").getAttribute("href"),
        baseUrl + "/images/paper/t2mem.webp");
      await p.locator(".lightbox-close").click();
      await p.waitForFunction(() => !document.body.classList.contains("lightbox-open"));
      assert.equal(await failed.evaluate((el) => el === document.activeElement), true);
      await p.locator("#metamem .paper-image-link").click();
      await p.locator(".lightbox-img").waitFor();
      assert.equal(await p.locator(".lightbox-status").isVisible(), false);
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => !document.body.classList.contains("lightbox-open"));
      assert.deepEqual(errors, []);
      results.push({ engine: name, scenario: "404, scrolling and preview recovery", status: "pass" });
      await context.close();
    }
    // Explicit feature fallback: a full-size link works when dialog is unavailable.
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(() => {
      HTMLDialogElement.prototype.showModal = undefined;
      window.IntersectionObserver = undefined;
      window.ResizeObserver = undefined;
    });
    const p = await context.newPage();
    await p.goto(baseUrl + "/zh_cn/");
    const link = p.locator(
      '.paper-image-link[href="/images/paper/t2mem.webp"]',
    );
    assert.equal(await link.getAttribute("role"), null);
    await link.click();
    await p.waitForURL("**/images/paper/t2mem.webp");
    await p.goBack();
    await p.waitForURL("**/zh_cn/");
    results.push({
      engine: name,
      scenario: "dialog and observer unavailable",
      status: "pass",
    });
    await context.close();
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const name of process.argv.slice(2).length
    ? process.argv.slice(2)
    : ["chromium", "webkit", "firefox"]) {
    await run(name);
    console.log(name, "compatibility passed");
  }
  fs.writeFileSync(
    require("path").join(reportDir, "compat-results.json"),
    JSON.stringify(results, null, 2),
  );
})().catch((e) => {
  console.error(e);
  fs.writeFileSync(
    require("path").join(reportDir, "compat-results.json"),
    JSON.stringify({ completed: results, error: String(e) }, null, 2),
  );
  process.exit(1);
});
