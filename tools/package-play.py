#!/usr/bin/env python3
"""Build a game-only ZIP from the verified dist snapshot, without private refs."""
import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

PROJECT = Path(__file__).resolve().parents[1]
BUILD = PROJECT / "dist"
PREFIX = "Quiet-District"
EXTRA = ["PLAY-WINDOWS.cmd", "tools/play.py"]
README = """Тихий район

Это готовая браузерная игра. Для запуска не нужны npm, аккаунт или интернет.
Распакуйте архив целиком. В Windows с установленным Python 3 откройте
PLAY-WINDOWS.cmd. В Linux или macOS выполните python3 tools/play.py.

Игра откроется по адресу http://127.0.0.1:8000/. Можно открыть его вручную.
Не открывайте dist/index.html напрямую с диска: браузер может запретить
загрузку игровых модулей. Для остановки сервера нажмите Ctrl+C.

Сохранения и альбом остаются в вашем браузере по этому адресу. Игра не
отправляет снимки на сервер. Другой адрес или профиль браузера открывает
отдельное сохранение.

Управление: WASD — идти, Shift — бежать, C — присесть, E — подобрать предмет,
F — фонарик, M — карта и журнал, P — фоторежим, Esc — пауза. При открытом
журнале выберите место и нажмите «Вести по маршруту». В фоторежиме можно
сохранить снимок в альбом или скачать JPG.

В архив входят только игровая сборка и несколько файлов для локального
запуска. Исходные материалы, тесты и приватные референсы находятся в
репозитории, отдельно от игрового архива.
"""


def valid_files():
    if not (BUILD / "index.html").is_file():
        raise FileNotFoundError("Run from the full verified source checkout.")
    paths = sorted(BUILD.rglob("*")) + [PROJECT / x for x in EXTRA]
    for path in paths:
        if path.is_symlink():
            raise RuntimeError(f"Unexpected symlink in playable distribution: {path.name}")
        if path.is_file():
            yield path


def add(archive, name, data):
    entry = ZipInfo(f"{PREFIX}/{name}", date_time=(2020, 1, 1, 0, 0, 0))
    entry.compress_type = ZIP_DEFLATED
    entry.external_attr = 0o100644 << 16
    archive.writestr(entry, data)


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archive", type=Path)
    args = cli.parse_args(argv)
    destination = args.archive.resolve()
    if BUILD.resolve() in destination.parents:
        cli.error("Write the archive outside dist.")
    if destination.exists():
        cli.error("Choose a new archive name; existing archives are not overwritten.")
    files = list(valid_files())
    with ZipFile(destination, "x", compression=ZIP_DEFLATED, compresslevel=8) as archive:
        for path in files:
            add(archive, path.relative_to(PROJECT).as_posix(), path.read_bytes())
        add(archive, "START-RU.txt", README.encode("utf-8-sig"))
    with ZipFile(destination) as archive:
        bad = archive.testzip()
        if bad:
            raise RuntimeError(f"Damaged ZIP entry: {bad}")
    print(f"{destination.name}: {len(files) + 1} files, {destination.stat().st_size:,} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
