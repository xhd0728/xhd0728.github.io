"""Run offline browser tests on a private, ephemeral production preview."""
import argparse
import os
import subprocess
import tempfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def handle(self):
        try:
            super().handle()
        except (ConnectionResetError, BrokenPipeError):
            # A tab can close a keep-alive connection while we await the next request.
            pass

    def log_message(self, *args):
        pass


class Preview(ThreadingHTTPServer):
    # Image-heavy pages can open many connections before the server accepts them.
    request_queue_size = 256


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engines", nargs="*", help="chromium webkit firefox (default: all)")
    args = parser.parse_args()
    engines = args.engines or ["chromium", "webkit", "firefox"]
    if set(engines) - {"chromium", "webkit", "firefox"}:
        parser.error("choose chromium, webkit or firefox")
    root = Path(__file__).resolve().parents[1]
    site = root / "_site"
    if not (site / "index.html").exists():
        parser.error("first build the production site with JEKYLL_ENV=production bundle exec jekyll build")
    reports = os.environ.get("REPORT_DIR") or tempfile.mkdtemp(prefix="homepage-checks-")
    print(f"Browser reports in {reports}", flush=True)
    with Preview(("127.0.0.1", 0), partial(Handler, directory=str(site))) as server:
        origin = f"http://127.0.0.1:{server.server_port}"
        env = {**os.environ, "SITE_URL": origin, "REPORT_DIR": str(Path(reports).resolve())}
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            for suite in ("smoke", "compat", "analytics", "accessibility"):
                standard = suite in {"smoke", "compat"}
                if not standard and "chromium" not in engines:
                    continue
                command = ["node", f"scripts/browser_{suite}.cjs"]
                subprocess.run(command + (engines if standard else []), check=True, env=env, cwd=root)
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
