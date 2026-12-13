# lky 客户 · 智讯超级员工 全盘设置说明

客户：**智讯网络科技有限公司｜链客云私域增长系统**
系统：zhixunaiworker（智讯超级员工本地独立交付系统）
本文档记录「设帐号 → 登记租户 → 配品牌 → 主界面接模型」全链路的落地状态与剩余步骤。

---

## GEO 审计（2026-12-12，本机 scratch 实例实测）

lky GEO 版块已实测通过（零依赖 Node 站点，本机 13973 临时实例 + 96/96 单测全过）：

- ✅ `/llms.txt` / `/sitemap.xml` / `/robots.txt` / `/insights` / `/download` / `/admin` / `/` 全部 200
- ✅ 首页 JSON-LD 图表（WebSite/Organization/SoftwareApplication/FAQPage/Person）完整
- ✅ GEO 文章页有 Article JSON-LD + FAQ 结构
- ✅ LLM 专用 robots（GPTBot / PerplexityBot / DeepSeekBot / Bytespider / OAI-SearchBot / Baidu）全允许
- ✅ 登录流程：随机初始口令 → 首次登录 200；失败 5 次锁定 15 分钟 → 429
- ✅ GEO 抓取自检页（实时预览 llms.txt + sitemap）可达

⚠️ 需客户核对：llms.txt / sitemap 顶部「官方下载页（备用）」指向第二个域名 `https://live.bfjzs.com/download`——如这是遗留/测试链接，应改成客户正式下载页或删除；否则 AI 引擎会把它当作官方入口。

AI 员工 GEO 工作台（SPA「GEO 工作台」）注意：体检/周期监测会调用模型通道（localStorage 自定义通道）——目前构建是 VITE_LOCAL_MODE，平台默认通道禁用，**未配置客户自定义通道前，监测不会产出真实数据**；配置路径见「三、主界面待填」。

## 一、已完成（2026-12-12）

| # | 项 | 状态 |
|---|---|---|
| 1 | 8791 业务服务（AI-SUPER-WORKER 主界面）| ✅ 运行中，`/app/` 200 |
| 2 | 8787 交付中心（管理台 + 客户端接口）| ✅ 运行中，`/admin` 200 |
| 3 | 管理台管理员口令 | ✅ 已从历史默认口令改掉（≥10 位、含字母和数字）；旧会话失效；旧默认口令已失效（401） |
| 4 | lky 客户租户登记 | ✅ `id=lky` / `name=链客云私域增长系统` / `plan=标准版` / `deviceLimit=3` / `expiresAt=null`（永久）/ `features=[chat, customer, task]` / `status=active` |
| 5 | 品牌与端点 | ✅ `brand=智讯网络科技有限公司` / `product=链客云私域增长系统` / `appId=com.zhixun.lky`；端点保持本机 `127.0.0.1:8791` / `:8787`（线上需改） |
| 6 | 登录失败限流（对标客户 lky 站口径） | ✅ 同 IP 15 分钟内失败 5 次锁定 15 分钟（429）；XFF 可信由 `TRUST_PROXY` 控制 |
| 6 | 运营数据不入库 | ✅ `server/data/` 已从 git 移除（含口令哈希、租户/设备/审计/版本记录） |

## 二、客户那台机器（待客户侧执行）

**智讯超级员工 Windows 客户端安装包并未提交进仓库**（`.exe` 被 `.gitignore` 排除）。客户端启动逻辑见 `client/src/main/index.js`：

1. 启动前设环境变量：`ZX_TENANT=lky`、`ZX_CENTER=http://127.0.0.1:8787`（客户机器为局域网部署时改为客户机器的地址）
2. 客户端启动链路：拉品牌 `/api/brand` → 租户授权 `/api/tenant/verify`（带机器码 + 租户 ID）→ 按 `features` 裁剪 → 灰度更新检查 `/api/update/check` → 主界面窗口加载 `rendererUrl`
3. 授权通过则 `state.token` 持久化；授权失败显示明确提示页不白屏
4. 设备自动注册，管理台「商户台账」可看到 lky 对应机器绑定（上限 3 台）

**前提是先有安装包。** 当前仓库只剩交付脚本与品牌配置（`智讯AI员工/` 下的 `7zsfx.conf`、`install.cmd`、`register.ps1` 等小文件），`zhixun-delivery/runtime/ZhixunAIEmployee.exe` 干净运行时主程序也**未提交**。重建路线二选一：

- 方案 A：提供一份已构建的 `ZhixunAIEmployeeSetup-*.exe`（含主 exe），落 `server/data/releases/` 或发给客户手动安装；
- 方案 B：补入干净运行时 `ZhixunAIEmployee.exe` 后执行 `node scripts/build-installer.js 1.0.0` 重建。

## 三、主界面待填（客户侧）

后端不提供对主界面的「代配」：**「模型接入」、「品牌配置」等数据存浏览器 localStorage**（如 `ai-employee:platform-channels`、`ai-employee:brand-config`），只能在 8791 主界面手动填：

- **模型接入（关键）**：左侧「模型接入」→ 选「自定义通道」→ 填客户已确定的 `baseUrl` + `apiKey`（平台通道 = 配额共享、受限，不是客户独立通道）。
- **品牌配置**：「品牌配置」（品牌名称/行业/口号/Logo 等），按链客云业务填。
- **GEO 同步/客服同步**：需要接客户真实的企微后台才有数据（见 `zhixun-delivery/services/wecom-kf-service/`，默认 8793）。

## 四、lky 业务功能映射

| lky 业务 | 智讯超级员工对应 | 备注 |
|---|---|---|
| 官网首页 / GEO 发文 | 内容工厂（搜文生成 + 独立网页）+ 模板中心 | 生成文章后手动发布到lky站点 |
| 全端浏览统计 | 数据看板（含私域与数据模块） | 主界面内视图，数据本地 |
| 微信私域/企微客服 | 企微私域（备选，走 `services/wecom-kf-service` :8793） | 需企微 `corpId/kfSecret/token` 配置，未接入 |
| 下载页 / 二维码 | 页面内容，非本系统 | lky 自有静态页面 |

口径：**智讯超级员工不承载 lky 官网本体与部署（lky 自己的宝塔流程），它是客户内部的 AI 员工工作台**。

## 五、运营期间

- **到期提醒**：商户「到期时间」留空 = 永久；30 天内标黄、已过期标红（管理台台账）
- **到期处理**：延期 → 编辑租户；到期 → 停用（`status` 改为 `disabled`）或删除租户（设备记录保留可清理）
- **版本灰度**（若客户要升级到新版本）：① 把产物放 `server/data/releases/` → ② 管理台「版本与灰度」登记 → ③ 灰度百分比/白名单 → ④ 命中模拟确认 → ⑤ 发布后客户端启动自动检查
- **备份**：升级/覆盖代码前**必须先备份 `server/data/` 和 `public/uploads/`（lky 服务器）**；本仓库不保存这两个目录的运行数据
- **合规提醒**：lky 官网由客户自行运营（GEO 发文/统计等）不属于本系统的职责，本系统不连接 lky 线上服务

## 六、待办（按顺序）

1. 截至本文件写作时（2026-12-12）仍未提供：**客户已确定的模型通道 Base URL + API Key** —— 提供后按「三、主界面待填」在登录态主界面完成接入；
2. 客户机器需安装运行时并启动客户端：**安装包未提交进仓库**（见二）；
3. **HTTPS 8792**：`certs/key.pem` 未生成（按设计不入库）；线上部署时套 HTTPS 反向代理或重新生成自签证书；
4. 旧口令 `zhixun@2026` 已失效，若有人还记得它会被拒绝 — 不要在外部文档中再次记载。
