# zhixunaiworker · 智讯超级员工本地独立交付系统

一套完全部署在本机的数字员工交付系统：桌面客户端、本地交付中心、本机业务服务、升级通道与交付物料均由智讯科技自主掌握，不依赖外部业务后台。

## 组成

| 目录 | 说明 |
|------|------|
| `zhixun-delivery/` | 交付系统主体（客户端源码、交付中心 :8787、本机业务服务 :8791、更新器、打包脚本） |
| `zhixun-delivery/local-site/public-app/` | **AI-SUPER-WORKER 构建产物**（智讯超级员工主界面，挂在 `/app/`，根路径与 `/index.html` 自动跳转） |
| `zhixun-delivery/services/` | 配套服务：远程指令网关（:8788）、常驻调度 worker（:8789）、微信客服自动回复（:8793），启动说明见 `zhixun-delivery/README.md`「配套服务」节 |
| `zhixun-web/` | 轻量品牌联调服务（:3000，接口为空壳） |
| `智讯AI员工/` | 已打好的 Windows 安装包与交付物料 |
| `app/` | 客户端资源 |

## 快速开始

```bash
# 1. 本机业务服务（8791/8792）：/ 与 /index.html -> /app/（AI-SUPER-WORKER 主界面，唯一入口）
node zhixun-delivery/local-site/server.js

# 2. 交付中心（8787）：租户授权 / 版本灰度 / 升级包 / 审计
node zhixun-delivery/server/server.js

# 3. 生成交付包
node zhixun-delivery/scripts/pack.js 1.0.0 dist
```

## AI-SUPER-WORKER 整合说明（2026-12-02）

- 主界面已切换为 AI-SUPER-WORKER（React 构建产物，hash 路由，本地优先数据层）。
  更新方式：在 AI-SUPER-WORKER 仓库 `ai-super-employee/` 执行 `npm run build`，
  把 `dist/` 整体覆盖到 `zhixun-delivery/local-site/public-app/`。
- **旧镜像界面已退役**（2026-12-03）：真实站点镜像前端（原 `local-site/public/`）与本地模拟引擎（原 `engine.js`/`lib/`/`data/`）已从仓库移除（git 历史可找回）；`/index.html` 与根路径一律 302 跳转 `/app/`，旧 `/api/*` 返回 404，不再返回种子数据。系统只保留 AI-SUPER-WORKER 主界面一个入口。
- **本地免登录模式已实现**（2026-12-02）：AI-SUPER-WORKER 以 `VITE_LOCAL_MODE=1` 构建时免登录、数据存浏览器 localStorage、模型走「模型接入」自定义通道；本目录的 public-app 即本地模式构建。更新方式不变（在 AI-SUPER-WORKER 仓库执行 `VITE_LOCAL_MODE=1 npm run build` 后覆盖 public-app）。
- **安装包重建缺口**：`scripts/build-installer.js` 需要干净运行时主程序
  `zhixun-delivery/runtime/ZhixunAIEmployee.exe`，该文件未提交进仓库；
  目前只有 `智讯AI员工/` 里预打的安装包可用。要恢复重建能力，需补入该 exe。

详细架构见 `zhixun-delivery/README.md`。
