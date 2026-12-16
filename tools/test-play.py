"""Local launcher smoke: python3 tools/test-play.py."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from urllib.error import HTTPError
from urllib.request import urlopen

from play import HOST, ROOT, create_server


class PlayTest(unittest.TestCase):
    def test_only_the_build_is_served_with_browser_mime_types(self):
        with create_server(0) as server:
            runner = Thread(target=server.serve_forever, daemon=True)
            runner.start()
            try:
                address = f"http://{HOST}:{server.server_port}"
                with urlopen(address + "/", timeout=4) as response:
                    self.assertEqual(response.read(), (ROOT / "index.html").read_bytes())
                with urlopen(address + "/engine/main.js", timeout=4) as response:
                    self.assertEqual(response.headers.get_content_type(), "text/javascript")
                with urlopen(address + "/district.webmanifest", timeout=4) as response:
                    self.assertEqual(response.headers.get_content_type(), "application/manifest+json")
                for unavailable in ("/references/README.md", "/assets/"):
                    with self.assertRaises(HTTPError) as raised:
                        urlopen(address + unavailable, timeout=4)
                    self.assertEqual(raised.exception.code, 404)
            finally:
                server.shutdown()
                runner.join()

    def test_missing_build_is_detected_before_opening_a_browser(self):
        with TemporaryDirectory() as folder:
            with self.assertRaises(FileNotFoundError):
                create_server(0, Path(folder))


if __name__ == "__main__":
    unittest.main()
