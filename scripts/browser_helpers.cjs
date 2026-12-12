const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const playwright = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const baseUrl = process.env.SITE_URL || "http://127.0.0.1:4173";
const preview = new URL(baseUrl);
assert(["127.0.0.1", "localhost", "[::1]"].includes(preview.hostname), "Use a local preview");
const reportDir = process.env.REPORT_DIR ||
  fs.mkdtempSync(path.join(require("node:os").tmpdir(), "homepage-checks-"));
fs.mkdirSync(reportDir, { recursive: true });

function launch(name) {
  const chrome = process.env.CHROMIUM_EXECUTABLE;
  return playwright[name].launch(name === "chromium" && chrome ? { executablePath: chrome } : {});
}

async function localContext(browser, options) {
  const context = await browser.newContext({ serviceWorkers: "block", ...options });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === preview.origin ? route.continue() : route.abort(),
  );
  return context;
}

async function runSuite(filename, testEngine, results) {
  const requested = process.argv.slice(2);
  const output = path.join(reportDir, filename + "-results.json");
  try {
    for (const name of requested.length ? requested : ["chromium", "webkit", "firefox"]) {
      const before = results.length;
      await testEngine(name);
      console.log(name, filename, "passed", results.length - before, "checks");
    }
    fs.writeFileSync(output, JSON.stringify(results, null, 2));
  } catch (error) {
    fs.writeFileSync(output, JSON.stringify({ completed: results, error: String(error) }, null, 2));
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { baseUrl, reportDir, launch, localContext, runSuite };
