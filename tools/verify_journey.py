"""Run journey logic and mocked camera/GPS integration tests in headless Edge.

Uses a temporary browser profile; never reads or changes the user's Safari/Edge data.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread
import os
import subprocess
import tempfile
import argparse

ROOT = Path(__file__).resolve().parents[1]
finished = Event()
results = []


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path != "/__test_results":
            self.send_error(404)
            return
        results.append(self.rfile.read(int(self.headers["Content-Length"])).decode())
        self.send_response(200)
        self.end_headers()
        finished.set()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("test_page", nargs="?", default="tests/journey.test.html")
    args = parser.parse_args()
    test_page = (ROOT / args.test_page).resolve()
    relative_test = test_page.relative_to(ROOT).as_posix()
    if not test_page.is_file() or test_page.suffix != ".html":
        raise SystemExit("Test page must be an HTML file in the workspace.")
    browser_path = Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
    if not browser_path.is_file():
        raise SystemExit("Microsoft Edge was not found.")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with tempfile.TemporaryDirectory(prefix="photo-mosaic-journey-") as profile:
            # Verify the cleanup target is the dedicated temporary profile.
            Path(profile).resolve().relative_to(Path(tempfile.gettempdir()).resolve())
            process = subprocess.Popen([
                str(browser_path), "--headless", "--disable-gpu", "--no-first-run",
                "--user-data-dir=" + profile,
                f"http://127.0.0.1:{server.server_port}/{relative_test}"
            ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                if not finished.wait(50):
                    raise RuntimeError("Browser tests timed out.")
                print(results[0], flush=True)
                if not results[0].startswith("PASS"):
                    raise SystemExit(1)
            finally:
                process.terminate()
                process.wait(timeout=10)
    finally:
        server.shutdown()
