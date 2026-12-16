#!/usr/bin/env python3
"""Serve only the local playable build, keeping the original save address."""
import argparse
import errno
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import webbrowser


ROOT = Path(__file__).resolve().parents[1] / "dist"
HOST, DEFAULT_PORT = "127.0.0.1", 8000


class GameFiles(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".webmanifest": "application/manifest+json",
        ".webp": "image/webp",
        ".woff": "font/woff",
    }

    def __init__(self, *args, directory=ROOT, **kwargs):
        self.root = Path(directory).resolve()
        super().__init__(*args, directory=str(self.root), **kwargs)

    def send_head(self):
        try:
            path = Path(self.translate_path(self.path)).resolve()
            path.relative_to(self.root)
            if path.is_dir():
                entry = (path / "index.html").resolve()
                entry.relative_to(self.root)
                if not entry.is_file():
                    self.send_error(404)
                    return None
        except (OSError, RuntimeError, ValueError):
            self.send_error(404)
            return None
        return super().send_head()


def create_server(port=DEFAULT_PORT, root=ROOT):
    if not (root / "index.html").is_file():
        raise FileNotFoundError("Can't find dist/index.html; extract the whole project first.")
    return ThreadingHTTPServer((HOST, port), partial(GameFiles, directory=root))


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--port", type=int, default=DEFAULT_PORT,
                     help="local port (different ports have separate browser saves)")
    cli.add_argument("--no-browser", action="store_true", help="print the URL without opening it")
    args = cli.parse_args(argv)
    if not 1024 <= args.port <= 65535:
        cli.error("--port must be between 1024 and 65535")
    try:
        server = create_server(args.port)
    except FileNotFoundError as e:
        cli.exit(1, str(e) + "\n")
    except OSError as e:
        if e.errno in (errno.EADDRINUSE, 10048):
            cli.exit(1, f"Port {args.port} is busy. Close the other server, or use --port 8001. "
                        "A different address stores its own progress and photos.\n")
        raise
    with server:
        url = f"http://{HOST}:{server.server_port}/"
        print(f"Quiet District: {url}  (Ctrl+C to stop)", flush=True)
        if not args.no_browser:
            Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
