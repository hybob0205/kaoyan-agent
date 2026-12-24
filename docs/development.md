# 有研在先 · 开发与数据维护

[返回使用指南](../README.md) · [源码仓库](https://github.com/hybob0205/kaoyan-agent) · [下载已构建的版本](https://github.com/hybob0205/kaoyan-agent/releases)

## 从源码启动

以下命令从仓库根目录执行。推荐 Python 3.13、Node.js 24 和 pnpm 11。`frontend/` 使用 React、TypeScript、Vite 和 Capacitor；`backend/` 使用 FastAPI、SQLAlchemy、Alembic 和 LangGraph。电脑模式默认使用 SQLite，向量检索使用 Chroma。

```bash
git clone https://github.com/hybob0205/kaoyan-agent.git
cd kaoyan-agent
```

安装 Python 依赖，操作系统不同只需选一组：

```bash
# macOS / Linux
python3.13 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
```

```powershell
# Windows PowerShell
py -3.13 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

安装网页依赖：

```bash
cd frontend
pnpm install --frozen-lockfile
cd ..
```

| 用途 | macOS / Linux | Windows |
| --- | --- | --- |
| 手机与电脑共同使用 | `bash scripts/start-lan.sh` | `.\scripts\start-lan.bat` |
| 开发后端（终端一） | `bash scripts/start-backend.sh` | `.\scripts\start-backend.bat` |
| 开发前端（终端二） | `bash scripts/start-frontend.sh` | `.\scripts\start-frontend.bat` |

开发模式打开 [5175](http://127.0.0.1:5175/)，Vite 将 `/api` 代理到 [8003](http://127.0.0.1:8003/docs)。局域网模式在 8003 同时提供页面和 API，不要同时启动两个后端。只有局域网模式会开启研习室与拾错的自动同步。源码版启动局域网服务会重新构建前端；发布的 LAN 包使用随包提供的 `frontend/dist/`。

根目录的 `.env` 可覆盖默认路径和端口，变量名见仓库中的 `.env.example`。局域网首次启动会生成 `.run/lan-secrets.env`，请保留这个文件。更换电脑后，如果模型密钥提示需重新保存，请先核对密钥文件是否与数据库配套。

## 电脑数据备份与迁移

1. 先在各浏览器导出尚未同步的研习记录，再停止后端。以下示例使用默认目录，目标必须是**尚不存在**的新目录。
2. 从根目录运行下列命令。第一条备份，第二条演示恢复到新目录，均会检查 SQLite 完整性。Windows 请将 `backend/.venv/bin/python` 换为 `.\backend\.venv\Scripts\python.exe`。

```bash
backend/.venv/bin/python backend/scripts/copy_data_dir.py data ../kaoyan-backup
backend/.venv/bin/python backend/scripts/copy_data_dir.py ../kaoyan-backup ../kaoyan-restored
```

3. 另行妥善备份 `.run/lan-secrets.env` 和已有的 `.env`，不要上传到仓库。复制脚本只复制数据目录。自定义数据库文件名须加 `--database-name 文件名.db`；设置了 `DATA_ROOT` 或 `DATABASE_URL` 时请核对数据库、上传文件和向量索引的位置。
4. 升级到新解压目录时，先保留旧目录。将已校验的数据放入新目录的 `data/`，还原对应密钥文件，按新版本说明安装依赖、启动服务。确认账号、计划、资料和错题正常后再清理旧副本。

**旧库没有 Alembic 版本记录时**，请勿直接初始化。先离线备份，再在 `backend/` 中运行下列命令。脚本仅接纳已识别的旧表结构；若报告差异，应先核对旧版本。

```bash
.venv/bin/python scripts/adopt_existing_db.py ../data/kaoyan.db
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m alembic current
```

## 测试与构建

```bash
cd backend
.venv/bin/python -m pytest -q
cd ../frontend
node --test tests/*.test.mjs
pnpm run build
```

**局域网 ZIP**：从仓库根目录重新构建同源网页，再执行打包脚本。不要使用带本机 API 地址的构建。产物写入 `releases/`，只选取后端运行文件、网页构建、题库目录所需文件、启动脚本和文档。

```bash
cd frontend
VITE_API_BASE_URL= pnpm run build
cd ..
backend/.venv/bin/python scripts/package_lan.py
```

**Android**：使用 JDK 21、Android SDK Platform 35 和 Build Tools 34.0.0，设置 `ANDROID_HOME`。在 `frontend/` 中运行：

```bash
pnpm android:sync
cd android
./gradlew :app:assembleDebug
./gradlew :app:assembleRelease
```

Windows 可在 PowerShell 设置 `$env:VITE_API_BASE_URL = ''`，然后分别执行 `pnpm run build`、`pnpm exec cap sync android`，在 `android` 目录用 `.\gradlew.bat` 构建。

调试包名为 `com.kaoyan.agent`；正式版为 `com.kaoyan.agent.release`，各自保留独立数据。`assembleRelease` 生成 `app/build/outputs/apk/release/app-release-unsigned.apk`，分发前须用 Android SDK 的 `apksigner` 签名，再执行 `apksigner verify --verbose --print-certs` 和 `zipalign -c 4`。后续覆盖更新须沿用相同包名与签名，并提高 `versionCode`。签名材料只在发布机器上管理。
