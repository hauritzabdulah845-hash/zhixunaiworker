# 智讯AI员工 · 本地独立交付系统

一套完全部署在本机的数字员工系统：业务服务、交付中心、桌面客户端、升级通道和交付物料均由智讯科技自主掌握，不依赖任何外部业务后台或升级源。

## 架构

```
┌──────────────────────┐        ┌──────────────────────────┐
│  智讯AI员工桌面客户端  │  HTTP  │  本地交付中心 127.0.0.1:8787 │
│  - 品牌与端点拉取     │ ─────> │  - 租户授权 / 版本灰度      │
│  - 版本检查与回滚     │ <───── │  - 升级包下载 / 审计        │
└──────────┬───────────┘        └──────────────────────────┘
           │ 加载业务界面
           ▼
┌──────────────────────┐
│  本机业务服务 :8791   │  AI-SUPER-WORKER 主界面（/app/ 唯一入口），不连接外部服务
└──────────────────────┘
```

## 目录

| 路径 | 说明 |
|------|------|
| `runtime/` | 自带的干净 Electron 运行时（无第三方品牌文件） |
| `client/` | 客户端主进程与预加载源码 |
| `updater/` | 更新器（asar 热更 + 整包 + 回滚） |
| `server/` | 交付中心服务（零第三方依赖） |
| `scripts/` | 构建、打包、发布、品牌清理脚本 |
| `dist/` | 交付包与安装包产物 |
| `local-site/` | 本机业务服务（8791/8792，客户端默认连接）：只托管 AI-SUPER-WORKER 主界面（public-app，/app/），根路径与 /index.html 跳转 /app/；旧镜像界面与模拟引擎已于 2026-12-03 退役 |
| `services/` | 配套服务（远程指令网关 / 微信客服自动回复 / 常驻调度 worker，见下节） |
| `zhixun-web/` | 轻量联调服务（3000，接口为空壳，仅用于品牌联调） |

## 快速开始

```bash
# 1. 启动本机业务服务（8791/8792，主界面 /app/）
node local-site/server.js

# 2. 启动交付中心
node server/server.js

# 3. 启动客户端（使用干净运行时）
node scripts/run-local-client.js

# 4. 生成交付包与安装包
node scripts/pack.js 1.0.0 dist
node scripts/build-installer.js 1.0.0
```

## 安装包重建（必须在 Windows 上执行）

`build-installer.js` 现在会先做**一次性预检**，把所有缺失项连同修法列成清单再退出，
不再「改一处、跑一次、只报第一个错」。7-Zip 也不再写死 `C:/Temp/dyre/7zipfull/7z.exe`，
按 `ZX_7Z` / `SEVENZIP` 环境变量 → 历史路径 → 默认安装位置 → `PATH` 依次查找。

需要补齐三样：

**1. 干净运行时主程序 `runtime/ZhixunAIEmployee.exe`**
被 `.gitignore` 的 `*.exe` 规则排除，仓库里永远没有，必须在本机补入。三种取法任选：

| | 取法 | 说明 |
|---|---|---|
| A | `%LOCALAPPDATA%\Programs\ZhixunAIEmployee\ZhixunAIEmployee.exe` | 从已安装的客户端拷回（`install.cmd` 的安装位置） |
| B | `7z x ZhixunAIEmployeeSetup-*.exe` → `app\ZhixunAIEmployee.exe` | 从旧安装包解出 |
| C | 官方 `electron-v<版本>-win32-x64.zip`，把 `electron.exe` 改名成 `ZhixunAIEmployee.exe` | **最干净**，运行时零第三方成分；品牌由 `sanitize-runtime.mjs` 用 rcedit 重写 |

> C 是推荐做法：`resources/` 里的品牌文件来自本仓库，`sanitize-runtime.mjs` 会把
> PE 版本资源里的 `FileDescription/ProductName/CompanyName` 等全部改写为
> 「智讯AI员工 / 智讯科技」并换上 `app-icon.ico`，不残留任何原厂商痕迹。
> 下载地址形如 `https://github.com/electron/electron/releases/download/v<版本>/electron-v<版本>-win32-x64.zip`。

**2. 7-Zip** — 装到默认位置，或 `set ZX_7Z=C:\Program Files\7-Zip\7z.exe`。

**3. 依赖** — `cd zhixun-delivery && npm install`（提供 `asar` 与 `rcedit`）。

补齐后：

```bat
cd zhixun-delivery
node scripts/pack.js 1.0.0 dist
node scripts/build-installer.js 1.0.0
```

产物：`dist/ZhixunAIEmployeeSetup-1.0.0-<随机号>.exe`，并写 `dist/installer-info.json`
（文件名 / 大小 / sha256 / 构建时间）。把该 exe 与 `智讯AI员工/` 下的物料一起交付即可。

## 配套服务（services/）

主界面控制台的三个真实链路需要配套小服务，均为零第三方依赖的 Node 服务（Node 18+ 即可），
按需单独启动；不启动时控制台对应页面只走本地模拟/手动路径，不影响其他功能。
三个服务都是「复制 `config.example.json` 为 `config.json` 并填写」或用环境变量传配置，
缺必填项时启动会明确报错退出，不会静默失败。真实 `config.json` 与运行数据 `data/` 已在
仓库 `.gitignore` 中排除，勿提交。

### 1. im-bot-gateway · IM 远程指令网关（默认 :8788）

- **干什么**：飞书/HTTP 下达的一句话指令进入队列，控制台拉取后由用户确认、用登录身份执行；网关本身不执行任务。
- **对应控制台**：「远程指令」页 → 网关配置填服务地址 `http://127.0.0.1:8788` + 密钥 `adminSecret`。
- **启动**：

```bash
cd services/im-bot-gateway
cp config.example.json config.json   # 填 adminSecret（飞书接入再填 feishuVerificationToken / feishuEncryptKey）
npm start                            # 或 node src/server.mjs
node test/run-test.mjs               # 本地自测
```

### 2. wecom-kf-service · 微信客服自动回复服务（默认 :8793）

- **干什么**：客户在微信里给「微信客服」发消息 → 按规则回复指定内容或推送 AI 名片小程序；含客户档案同步、高意向提醒、控制台单条回复外发（`/api/send`）、黑白名单与群发。
- **对应控制台**：「客服渠道 / 企微私域」真实链路；控制台「企微客户同步」填服务地址 + 密钥 `adminSecret`。
- **端口**：默认 **8793**（早期示例写的 8787 与交付中心冲突，已修正）。若你手上的 `config.json` 仍是 8787，请改成空闲端口，控制台里填的服务地址也要对应改。
- **启动**：

```bash
cd services/wecom-kf-service
cp config.example.json config.json   # 填 corpId / kfSecret / token / encodingAesKey / miniAppId / adminSecret（port 已是 8793）
npm start
node test/run-test.mjs               # 本地自测（mock，不真发消息）
```

回复规则在 `rules.json`，改完重启服务生效；企微后台的回调 URL 需指向本服务的 `/wecom/callback`（公网部署时自行配 HTTPS 反代）。

### 3. scheduler-worker · 常驻调度 worker（默认 :8789）

- **干什么**：把控制台「定时任务」的计划镜像到常驻小服务上——存计划、算到期、记历史、心跳；关页面期间计划与历史不丢，页面重开时拉到期计划补跑。边界：不代跑需登录态的任务。
- **对应控制台**：「定时任务」→「常驻调度」卡，填服务地址 `http://127.0.0.1:8789` + `adminSecret` 后点「同步计划」。
- **启动**：

```bash
cd services/scheduler-worker
cp config.example.json config.json   # 填 adminSecret
npm start
node test/run-test.mjs               # 本地自测
```

各服务的完整配置项与接口说明见其目录内的 `README.md`。

## 管理台初始口令与数据不入库

- 首次启动：设置 `ZX_ADMIN_INITIAL_PASSWORD`（≥10 位、含字母和数字）作为初始口令，或不设置则随机生成、启动日志只显示一次；之后请尽快在管理台改口令，并删除该环境变量。
- 管理员口令哈希与全部运营数据（`server/data/`：租户/设备/审计/版本）**不进 git**；升级前必须先备份该目录。
- 配套服务 `services/*/config.json`（含密钥）同样不入库。

## 品牌与边界

- 产品名：智讯超级员工；公司名：智讯科技
- 业务地址默认 `http://127.0.0.1:8791`，交付中心默认 `http://127.0.0.1:8787`
- 密钥不入库：配套服务走环境变量或 `config.json`（已在 `.gitignore` 排除），
  模型通道 Key 只存使用者本机浏览器 `localStorage`，不进备份、不上云
- 交付中心与三个配套服务都开启了 CORS，控制台主界面（8791）可直接跨源调用；
  但 CORS 只放行无凭据请求，管理台 Cookie 仍是同源使用，密钥校验（`adminSecret`）不变
- 如需公网部署，需自行配置 HTTPS 反向代理与正式域名，系统不会主动回连任何外部服务
