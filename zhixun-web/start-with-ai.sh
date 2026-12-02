#!/usr/bin/env bash
# 用 OpenAI 兼容模型服务启动智讯AI员工。
# 用法：
#   OPENAI_BASE_URL=https://api.deepseek.com/v1 \
#   OPENAI_API_KEY=你的密钥 \
#   OPENAI_MODEL=deepseek-chat \
#   OPENAI_IMAGE_MODEL=你的生图模型 \
#   ./start-with-ai.sh
# 密钥只存在于当前 shell 环境变量，不写入任何文件。

: "${OPENAI_BASE_URL:?请设置 OPENAI_BASE_URL，例如 https://api.deepseek.com/v1}"
: "${OPENAI_API_KEY:?请设置 OPENAI_API_KEY}"
: "${OPENAI_MODEL:=gpt-4o-mini}"
: "${PORT:=3000}"

export OPENAI_BASE_URL OPENAI_API_KEY OPENAI_MODEL PORT
export OPENAI_IMAGE_MODEL="${OPENAI_IMAGE_MODEL:-dall-e-3}"
export OPENAI_VIDEO_MODEL="${OPENAI_VIDEO_MODEL:-}"

exec node "$(dirname "$0")/server.js"
