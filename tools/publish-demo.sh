#!/usr/bin/env bash
# 把画廊 + 实时演示页构建出来，发布成 GitHub Pages 的静态站点。
# 源码和演示分开存放：产物推到一个只放构建产物的演示仓库：
#   stratix-rts/stratix-token-bar-demo（Pages：从 main 分支根目录发布）
# 用法：npm run publish:demo
# 认证走 gh 登录的账号（gh auth login）。如果全局 git 配置把 github.com 改写到了镜像站、
# 又没有那里的凭据，就在运行时加 GIT_CONFIG_GLOBAL=/dev/null，并用 GIT_AUTHOR_* / GIT_COMMITTER_* 给出身份。
set -euo pipefail
cd "$(dirname "$0")/.."

DEMO_REPO="${DEMO_REPO:-stratix-rts/stratix-token-bar-demo}"
# 清掉系统里可能卡住的凭据助手（比如 osxkeychain 弹窗），只用 gh 的
export GIT_TERMINAL_PROMPT=0
export GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=credential.helper GIT_CONFIG_VALUE_0="" GIT_CONFIG_KEY_1=credential.helper GIT_CONFIG_VALUE_1='!gh auth git-credential'
export PATH="$(dirname "$(dirname "$(command -v node)")"):$PATH"

npx vite build
rm -rf dist/demo-repo
git clone --depth 1 "https://github.com/${DEMO_REPO}.git" dist/demo-repo
rsync -a --delete --exclude .git --exclude README.md --exclude LICENSE dist/gallery/ dist/demo-repo/
cp LICENSE dist/demo-repo/LICENSE
git -C dist/demo-repo add -A
if git -C dist/demo-repo diff --cached --quiet; then
  echo "演示站点没有变化"
  exit 0
fi
git -C dist/demo-repo commit -m "demo: update from stratix-token-bar@$(git rev-parse --short HEAD)"
git -C dist/demo-repo push origin HEAD:main
echo "已推送到 https://github.com/${DEMO_REPO} ，Pages 稍后自动更新"
