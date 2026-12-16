"""Local launcher smoke: python3 tools/test-play.py."""
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from urllib.error import HTTPError
from urllib.request import urlopen
from zipfile import ZipFile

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

    def test_playable_archives_have_only_current_game_files_and_are_reproducible(self):
        project = ROOT.parent
        package = run_path(str(project / "tools" / "package-play.py"))
        with TemporaryDirectory() as folder, redirect_stdout(StringIO()):
            first = Path(folder) / "first.zip"
            second = Path(folder) / "second.zip"
            self.assertEqual(package["main"]([str(first)]), 0)
            self.assertEqual(package["main"]([str(second)]), 0)
            self.assertEqual(first.read_bytes(), second.read_bytes())
            expected = {p.relative_to(project).as_posix(): p for p in ROOT.rglob("*") if p.is_file()}
            for name in ("PLAY-WINDOWS.cmd", "tools/play.py"):
                expected[name] = project / name
            with ZipFile(first) as archived:
                root = "Quiet-District/"
                self.assertEqual(set(archived.namelist()),
                                 {root + p for p in (*expected, "START-RU.txt")})
                for name, file in expected.items():
                    self.assertEqual(archived.read(root + name), file.read_bytes(), name)
                instructions = archived.read(root + "START-RU.txt").decode("utf-8-sig")
                self.assertIn("127.0.0.1:8000", instructions)
                self.assertIn("PLAY-WINDOWS.cmd", instructions)


if __name__ == "__main__":
    unittest.main()
