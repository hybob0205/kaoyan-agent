"""Package the LAN server with a prebuilt, same-origin web client."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]


def package() -> Path:
    version = json.loads((ROOT / 'frontend/package.json').read_text(encoding='utf-8'))['version']
    name = f'youyanzaixian-{version}-lan'
    target = ROOT / 'releases' / f'{name}.zip'
    target.parent.mkdir(exist_ok=True)
    dist = ROOT / 'frontend/dist'
    if not (dist / 'index.html').is_file():
        raise FileNotFoundError('请先构建同源前端')
    files = [ROOT / path for path in (
        'README.md', 'docs/preview.jpg', 'docs/development.md', 'backend/requirements.txt',
        'backend/alembic.ini', 'scripts/start_lan.py', 'scripts/prepare_lan.py',
        'scripts/start-lan.sh', 'scripts/start-lan.bat', 'scripts/start-lan.command',
        'data/uploads/.gitkeep', 'data/chroma/.gitkeep',
    )]
    for folder in ('backend/app', 'backend/migrations', 'backend/scripts'):
        files.extend(p for p in (ROOT / folder).rglob('*') if p.suffix in {'.py', '.swift', '.mako'})
    # The backend reads its question catalog directly from these sources.
    files.extend(ROOT / 'frontend/public/study-hub' / f for f in (
        'papers.js', 'english-papers.js', 'politics-papers.js', 'cs408-data.js',
    ))
    files.extend(p for p in dist.rglob('*') if p.is_file() and not p.name.startswith('.'))
    with ZipFile(target, 'w', compression=ZIP_DEFLATED) as archive:
        for file in sorted(files):
            if file.is_symlink() or not file.is_file() or file.suffix in {'.db', '.env', '.keystore', '.p12', '.pass'}:
                raise ValueError(f'不应打包：{file}')
            archive.write(file, f'{name}/{file.relative_to(ROOT).as_posix()}')
    return target


if __name__ == '__main__':
    print(package())
