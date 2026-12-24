#!/usr/bin/env bash
# 诺维 AI · Nuviora Hub — macOS 一键免「已损坏」安装脚本
# 用法：curl -fsSL https://hub.nwai.asia/install-mac.sh | bash
set -euo pipefail

APP_NAME="Nuviora-Hub.app"
FALLBACK_VER="1.7.1"
PRIMARY_ORIGIN="https://hub.nwai.asia"
SECONDARY_ORIGIN="https://nwai.asia"
CN_BACKUP_ORIGIN="http://39.100.73.101:8087"
GH_REPO="https://github.com/tangchengjiao/nuviora-hub"

echo ""
echo "=================================================="
echo "  诺维 AI · Nuviora Hub macOS 极速安装程序"
echo "  自动识别芯片 · 跳过隔离拦截 · 零密码自动启动"
echo "=================================================="
echo ""

if [ "$(uname -s)" != "Darwin" ]; then
  echo "✗ 本脚本仅适用于 macOS 系统。"
  exit 1
fi

# 1. 检测真实芯片架构（兼容 Rosetta 2 终端）
ARCH="$(uname -m)"
if [ "$ARCH" = "x86_64" ]; then
  TRANSLATED="$(sysctl -in sysctl.proc_translated 2>/dev/null || echo 0)"
  if [ "$TRANSLATED" = "1" ]; then
    ARCH="arm64"
  fi
fi

if [ "$ARCH" = "arm64" ]; then
  DMG_SUFFIX="aarch64"
  CHIP_LABEL="Apple 芯片 (M1–M4)"
else
  DMG_SUFFIX="x64"
  CHIP_LABEL="Intel 芯片 (x86_64)"
fi
echo "▶ [1/4] 检测到本机架构：${CHIP_LABEL}"

# 2. 动态获取最新版本号（优先 HTTPS 专属子域，失败回退主域与国内节点）
VERSION="$FALLBACK_VER"
MANIFEST_JSON="$(curl -fsSL --connect-timeout 5 --max-time 8 "${PRIMARY_ORIGIN}/release-manifest.json" 2>/dev/null || true)"
if [ -z "$MANIFEST_JSON" ]; then
  MANIFEST_JSON="$(curl -fsSL --connect-timeout 5 --max-time 8 "${SECONDARY_ORIGIN}/release-manifest.json" 2>/dev/null || true)"
fi
if [ -z "$MANIFEST_JSON" ]; then
  MANIFEST_JSON="$(curl -fsSL --connect-timeout 5 --max-time 8 "${CN_BACKUP_ORIGIN}/release-manifest.json" 2>/dev/null || true)"
fi
if [ -n "$MANIFEST_JSON" ]; then
  PARSED_VER="$(printf '%s\n' "$MANIFEST_JSON" | grep -m 1 '"version"' | sed -E 's/.*"version"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/' || true)"
  if printf '%s' "$PARSED_VER" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+'; then
    VERSION="$PARSED_VER"
  fi
fi

DMG_FILE="Nuviora-Hub_${VERSION}_${DMG_SUFFIX}.dmg"
PRIMARY_URL="${PRIMARY_ORIGIN}/releases/${DMG_FILE}"
SECONDARY_URL="${SECONDARY_ORIGIN}/releases/${DMG_FILE}"
CN_URL="${CN_BACKUP_ORIGIN}/releases/${DMG_FILE}"
GH_URL="${GH_REPO}/releases/download/v${VERSION}/${DMG_FILE}"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/nuviora-install.XXXXXX")"
DMG_PATH="${TMP_DIR}/${DMG_FILE}"
MNT_DIR="${TMP_DIR}/mnt"
mkdir -p "$MNT_DIR"

cleanup() {
  if mount | grep -Fq "$MNT_DIR"; then
    hdiutil detach "$MNT_DIR" -quiet 2>/dev/null || hdiutil detach "$MNT_DIR" -force -quiet 2>/dev/null || true
  fi
  rm -rf "$TMP_DIR" 2>/dev/null || true
}
trap cleanup EXIT

# 3. 优先从 HTTPS 专属下载站拉取，失败自动回退主域、国内节点与 GitHub 原链
echo "▶ [2/4] 正在下载 Nuviora Hub v${VERSION}（HTTPS 高速直连）..."
if ! curl -fL --progress-bar --connect-timeout 10 --retry 2 "$PRIMARY_URL" -o "$DMG_PATH"; then
  echo "  主站节点暂不可达，自动切换至备用 HTTPS 节点..."
  if ! curl -fL --progress-bar --connect-timeout 10 --retry 2 "$SECONDARY_URL" -o "$DMG_PATH"; then
    echo "  备用 HTTPS 暂不可达，自动切换至国内镜像节点..."
    if ! curl -fL --progress-bar --connect-timeout 10 --retry 2 "$CN_URL" -o "$DMG_PATH"; then
      echo "  镜像节点暂不可达，自动切换至 GitHub 原链下载..."
      curl -fL --progress-bar --connect-timeout 15 --retry 2 "$GH_URL" -o "$DMG_PATH"
    fi
  fi
fi

# 4. 挂载镜像并安全安装到应用程序目录
echo "▶ [3/4] 正在挂载镜像并安装到应用程序..."
hdiutil attach "$DMG_PATH" -nobrowse -readonly -mountpoint "$MNT_DIR" -quiet

SRC_APP="${MNT_DIR}/${APP_NAME}"
if [ ! -d "$SRC_APP" ]; then
  SRC_APP="$(find "$MNT_DIR" -maxdepth 2 -name "*.app" | head -n 1 || true)"
fi
if [ -z "$SRC_APP" ] || [ ! -d "$SRC_APP" ]; then
  echo "✗ 未在镜像中找到 ${APP_NAME}，请联系专属顾问（微信 SK10209）。"
  exit 1
fi

# 优先装入 /Applications；无写权限时自动装入 ~/Applications（无需 sudo）
if [ -w "/Applications" ]; then
  INSTALL_DIR="/Applications"
else
  INSTALL_DIR="${HOME}/Applications"
  mkdir -p "$INSTALL_DIR"
fi
TARGET_APP="${INSTALL_DIR}/${APP_NAME}"

# 如旧版本正在运行，先温和退出
if pgrep -x "Nuviora-Hub" >/dev/null 2>&1; then
  pkill -TERM -x "Nuviora-Hub" 2>/dev/null || true
  sleep 1
fi

rm -rf "$TARGET_APP" 2>/dev/null || true
ditto "$SRC_APP" "$TARGET_APP"

# 清除任何残留隔离标记，并确保本地签名一致性（兼容 macOS 15 / Apple Silicon）
xattr -cr "$TARGET_APP" 2>/dev/null || true
if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - "$TARGET_APP" >/dev/null 2>&1 || true
fi

echo "▶ [4/4] 安装完成！已部署至：${TARGET_APP}"
echo "✓ 正在为你自动启动 诺维 AI · Nuviora Hub..."
open "$TARGET_APP"
echo ""
echo "提示：后续版本支持软件内一键自动更新；同时原生支持新老双站密钥。如遇问题加微信 SK10209。"
