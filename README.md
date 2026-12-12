# Haidong Xin’s homepage

[English](https://xinhaidong.top/) · [简体中文](https://xinhaidong.top/zh_cn/) · [News feed](https://xinhaidong.top/feed.xml)

This Jekyll site is based on [acad-homepage](https://github.com/RayeRen/acad-homepage.github.io).
The two profiles share navigation, research cards, people links and metadata.

## Preview and validate

Use the Ruby version in `.ruby-version` with Bundler. Run commands from the repository root.

```sh
bundle install
bundle exec jekyll serve
```

For a production build, stop the preview server and run the following commands.
The production plugin fingerprints the compiled stylesheet, scripts and web fonts.
Keep plugins enabled and use a production build for publication.

```sh
JEKYLL_ENV=production bundle exec jekyll build
python3 scripts/check_site.py
python3 -m unittest scripts.test_badges
bash scripts/test_publish_branch.sh
```

The checker uses the Python standard library. It checks local files, anchors, translated
cards, canonical URLs, language alternates, structured data, badges, font coverage,
cache keys, site verification files, the sitemap and the Atom feed. The publishing test
creates a disposable local Git remote and permits only the file transport.

### Browser and accessibility checks

Use Node.js 22.12 or newer and Python 3.11 or newer. Tests start a private server on a
free loopback port, block external browser requests and write reports to a temporary
directory. Set `REPORT_DIR` to keep reports in a specific directory outside the site.

```sh
npm ci --ignore-scripts
npx playwright install chromium webkit firefox
npm test
```

For the CI subset, install only Chromium and run `npm test -- chromium`.
The browser tests cover both languages, keyboard and touch-sized controls,
section history, image previews, recovery from missing images and pages, and
navigation without JavaScript. Chromium also runs axe scans and offline analytics
tests. The individual scripts still support `SITE_URL` for a running local preview.

## Edit the content

| Change | Source |
| --- | --- |
| English and Chinese prose, news, education and experience | `_pages/includes/` and `_pages/includes_zh/` |
| Section order and modification dates | `_pages/about.md` and `_pages/zh_cn.md` |
| Shared section IDs and translated menu labels | `_data/navigation.yml` and `_data/languages.yml` |
| Profile links, job title, location and site settings | `_config.yml` |
| Organization names, links and logos | `_data/organizations.yml` |
| Papers and projects in display order | `_data/publications.yml` and `_data/projects.yml` |
| Resource links, DOI and arXiv identifiers | `_data/resource_badges.json` |
| GitHub repositories and saved counts | `_data/github_star_badges.json` |

Keep existing IDs stable for incoming links and language switching. A paper uses
`#<id>` and a project uses `#project-<id>`. Supply both summaries, both image
descriptions and the original image dimensions. Preserve contribution markers
with `<sup>` in author lists. Update `last_modified_at` on the profiles you change.
The sitemap and feed reuse those dates. The feed renders the two news sections.

### Regenerate local assets

- Put the full-size WebP in `images/paper/` or `images/projects/` using its data ID.
  With Pillow installed, run `python3 scripts/build_thumbnails.py` for the 400, 640
  and 800 px variants. The original stays available for the full-size preview.
- Run `python3 scripts/build_resource_badges.py` after changing static badge labels
  or colors. Review and commit the generated SVGs and manifest together.
- Run `python3 scripts/update_github_star_badges.py` to refresh saved stars.
  Each entry needs a repository and a saved label such as `Code Stars: 0`.
  Only the verified count enters the local SVG template. An unavailable service
  leaves the saved value in use.
- For icon or Chinese font changes, install `fonttools[woff]`. Run
  `python3 scripts/subset_icon_fonts.py` after changing icon classes. If the checker
  reports missing Chinese characters, download the
  [Noto Sans SC source](https://github.com/google/fonts/raw/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf)
  and run `python3 scripts/subset_chinese_font.py /path/to/NotoSansSC.ttf`.
  Commit the generated selectors, fonts, coverage manifest and stylesheet changes.

## Citation updates

```sh
python3 -m venv /tmp/homepage-citation
/tmp/homepage-citation/bin/python -m pip install -r citation/requirements.txt
/tmp/homepage-citation/bin/python -m unittest discover -s citation
```

The scheduled workflow runs daily at 09:17 in Shanghai. When `SERPAPI_API_KEY`
is configured, the updater checks the remaining quota and reserves five searches.
It can also read the public profile directly. A failed live fetch leaves the last
successful `google-scholar-stats` branch in place. The workflow can reuse previously
verified publications when only part of a fresh list is available.

Local builds use the manual default in `_data/google_scholar_stats.json`.
During publication, `python3 -m citation.prepare_site` replaces this file **in the
disposable checkout** with the matching author ID and validated count from the stats
branch. If that fails it tries the last published badge for the same author, then
keeps the manual default. Jekyll generates the citation SVG and both labels together.

## Analytics

`assets/js/analytics.js` runs only on production profile pages at the configured
origin. It waits for prerender activation and skips the configured providers when
Global Privacy Control or Do Not Track is enabled. The loader passes an allowlisted
campaign query to the initial page view. Fragment navigation emits a section event.

| Event | Identifier |
| --- | --- |
| `section_select` | Navigation anchor |
| `language_switch` | Destination language |
| `resource_open` | Resource type and paper, project or profile ID |

The custom handlers omit email addresses, link text and full destination URLs.
Busuanzi displays the site-wide page view total. The offline suite inspects queued
Google and Baidu commands and simulated network failures. Check actual event
delivery, provider-side automatic events and any Cloudflare-injected analytics in
their respective dashboards after publishing.

## Deployment

Pull requests run the production build, site and browser checks, citation tests
and local Git publishing tests. GitHub Actions uses Ubuntu 24.04. When changing
the runner, check the selected Ruby patch against the runner’s available builds.

A push to `main`, a manual run on `main` or a successful Scholar update starts
`Publish site for Cloudflare Pages`. The job checks out the latest main branch,
refreshes badges, builds and validates the site, then runs the Chromium suite.
The publisher compares the generated tree with `cloudflare-pages`, skips identical
or superseded builds and pushes a fast-forward commit. A concurrent write fails
safely. Rerun from the latest source after investigating the conflict.

For Cloudflare Pages use production branch `cloudflare-pages`, no preview branches,
an empty build command, output directory `.` and custom domain `xinhaidong.top`.
After a release check the Actions run, the generated branch and the Cloudflare
deployment separately. Verify both public URLs, the citation badge, the sitemap,
the 404 response and the cache headers on versioned assets.
