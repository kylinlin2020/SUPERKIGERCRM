<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/nococrm-logo-dark.svg">
    <img src="docs/images/nococrm-logo.svg" width="240" alt="NocoCRM">
  </picture>
</h1>

<p align="center"><strong>Your sales team just gained a 24/7 agent team.</strong></p>

<p align="center">Open-source B2B sales CRM · Built on NocoBase</p>

<p align="center">
  <a href="LICENSE.txt"><img src="https://img.shields.io/badge/license-NocoBase-blue" alt="NocoBase License"></a>
  <a href="https://github.com/nocobase/NocoCRM/tags"><img src="https://img.shields.io/github/v/tag/nocobase/NocoCRM?label=version&sort=semver&include_prereleases" alt="version"></a>
  <a href="https://www.nocobase.com"><img src="https://img.shields.io/badge/built%20on-NocoBase-1f6feb" alt="Built on NocoBase"></a>
</p>

<p align="center">
  <a href="https://solutions.nocobase.com/crm/"><strong>Try it online</strong></a> · <a href="https://www.nocobase.com/solution-crm/">Website</a>
</p>

<p align="center">
  <strong>English</strong> · <a href="docs/README.zh-CN.md">简体中文</a> · <a href="docs/README.zh-TW.md">繁體中文</a> · <a href="docs/README.ja-JP.md">日本語</a> · <a href="docs/README.ko-KR.md">한국어</a> · <a href="docs/README.de-DE.md">Deutsch</a> · <a href="docs/README.fr-FR.md">Français</a> · <a href="docs/README.es-ES.md">Español</a> · <a href="docs/README.pt-BR.md">Português</a> · <a href="docs/README.ru-RU.md">Русский</a> · <a href="docs/README.id-ID.md">Bahasa Indonesia</a> · <a href="docs/README.vi-VN.md">Tiếng Việt</a>
</p>

> **SUPERKIGER CRM** is a fork of [NocoCRM](https://github.com/nocobase/NocoCRM) built on NocoBase 3, customized for foreign-trade sales. The upstream documentation follows below.
> **SUPERKIGER CRM** 是基于 NocoCRM 的二次开发版本，面向外贸业务场景；上游说明保留在下方。

仓库：https://github.com/kylinlin2020/SUPERKIGERCRM

## SUPERKIGER 二开清单

### 品牌与界面
- SUPERKIGER 字标（亮/暗自适应）与 K 方标；界面标题改为 **KigerCRM**，页脚显示 `KigerCRM v…`
- 启用知识库与浏览器推送插件，个人设置新增「浏览器推送」

### 多币种与汇率
- 新增本位币、汇率设置与汇率历史记录
- 每日 09:00 自动抓取中国银行现汇买入价（www.boc.cn），支持手动「立即同步」，保留 4 位小数
- 商机、报表、统计、工作台与汇总支持本位币折算（缺汇率的币种单独标记）

### 产品与库存
- 产品目录实体：SKU、规格、HS 编码、单位、币种、单价、描述、启用状态与库存数量
- 单据行可选择产品，自动带出名称、单价与 HS 编码
- 交货单「发货」扣减库存：同产品多行聚合、行锁、防负库存、幂等，库存不足整单回滚

### 销售单据（单证）
- 9 种类型：报价单 QT、形式发票 PI、商业发票 CI、装箱单 PL、销售合同 SC、销售订单 SO、交货单 DN、原产地证 CO、收款收据 RC
- 行项目校验与金额重算、自动编号、状态机、审批期间锁定、单据转换链（`originDocumentId`）
- 卖方抬头、银行信息、运输信息、原产国、贸易术语（Incoterms 2020）与付款方式

### 打印与 PDF
- A4 HTML 打印页与 pdfmake PDF（`/print`、`/print.pdf`）
- 12 种语言标签、按语言选择中文/韩文字体、粗体、rejected/expired 水印
- 文件名含类型、编号与客户名（中文走 `filename*`）

### 审批
- 单据提交审批（幂等键、并发守卫、只允许当前审批回写）
- 审批结果回写单据状态（accepted / rejected / draft）
- 超期未决审批自动撤回并过期单据

### 邮件、WhatsApp 与 AI
- AI 邮件草稿回复、消息翻译（邮件与 WhatsApp）
- AI 计划可携带单证 PDF 发送邮件
- 新增 `whatsapp.send` 计划步骤：草稿预览、人工确认后发送
- 新增 `POST /api/translate`、`POST /api/mail/draft`

### 收款
- 收款实体与单据结算：已收/未收、部分/结清/超额、异币种折算
- 收款一键生成收据，收款变化同步收据快照

### 权限、安全与运维
- 新实体权限迁移、删除保护与引用行锁、并发审批防护
- 附件清理改为磁盘优先，新增备份核对命令 `pnpm nocobase app files check`
- 事务死锁/序列化失败有界重试

### 其他
- 金额统一两位小数舍入
- 大量新增测试（服务端逻辑与前端组件）

NocoCRM is an open-source B2B sales CRM built on [NocoBase](https://www.nocobase.com). It comes with 7 sales agents and integrates your email and WhatsApp: following up on leads and opportunities, replying to messages right away, and reviewing approvals with you. Agents suggest; you decide.

https://github.com/user-attachments/assets/b251f2d2-ed55-43e8-8526-507c1130eb5c

## Features

- **Automatic follow-up.** A new lead or deal, a customer's reply, a completed task, the morning check: an agent reads the whole context and puts the next step in your inbox, with the call, its confidence and its reasons. Records change only when you accept.
- **Every channel on one timeline.** Each person connects their own mailbox (Gmail, Microsoft 365 or any IMAP/SMTP server), and the company its WhatsApp Business number. Messages are matched to leads and contacts, and replies are drafted to go out from your own account.
- **7 sales agents.** Sales Expert to talk to on every page, plus six that work in the background: lead follow-up, opportunity follow-up, approval review, task preparation, company signals and form capture, each with its triggers, skills and a record of runs.
- **Smart capture.** Paste an email, a chat or a business card, and AI turns it into leads or an opportunity, checked against existing records, for you to review before saving. For a new company the name is enough: AI fills in its particulars from the web. Duplicate leads are found and merged.
- **Company signals.** Every morning, the company signals agent searches the web for news about the companies with open deals or on your watch list: funding, hiring, leadership changes, business moves and risks, with sources. An important one starts the follow-up of their open deals.
- **Approvals stop stalling.** The approval agent checks a discount or a term against your rules and past decisions, and drafts a recommendation and a comment for the approver.
- **The full sales cycle.** Leads, companies, contacts, opportunities, tasks, approvals and reports, with a pipeline board, a task calendar, search across every record (⌘K / Ctrl+K) and roles enforced per record by the server.
- **Customizable.** Write your prices, discount limits and follow-up cadence as business guidance in plain text, and every agent follows it; each agent's method is a skill you can edit. The source is open, so a coding agent can change the rest.
- **Self-hosted.** Your data stays on your servers, with the models of your choice: DeepSeek, OpenAI, Claude, Gemini, Qwen and more.

## Quick start

Just want a look? [Try it online](https://solutions.nocobase.com/crm/): you're signed in to a demo account, and all the data is made up.

### 1. Install

**With Docker.** One command, on Linux, macOS or Windows (in WSL) with Docker installed. It runs NocoCRM with PostgreSQL and keeps everything in `~/.nococrm`:

```bash
curl -fsSL https://raw.githubusercontent.com/nocobase/NocoCRM/main/scripts/get-nococrm/install.sh | sh
```

To try it out with the sample data:

```bash
curl -fsSL https://raw.githubusercontent.com/nocobase/NocoCRM/main/scripts/get-nococrm/install.sh | sh -s -- --sample-data
```

Other options also go after `sh -s --`, such as `--lang zh-CN`, which makes Simplified Chinese the default language. Running the command again moves to the latest release, backing up the data first; `--help` lists the other options.

**With a coding agent.** The easiest way to get the source code. Open Claude Code, Codex or Cursor where NocoCRM should go, and give it one of these.

To try it out with the sample data:

```text
Install NocoCRM from https://github.com/nocobase/NocoCRM and start it with the sample data, following its AGENTS.md and README.
```

To use it for real, on a new database with none of the sample data:

```text
Install NocoCRM from https://github.com/nocobase/NocoCRM and start it without the sample data, following its AGENTS.md and README.
```

For a Simplified Chinese installation, add "with Simplified Chinese as the default language" to either one.

**By hand.** You need Node.js 24 or later and pnpm 11 (`corepack enable`). The data goes into a SQLite file by default; PostgreSQL and MySQL work too.

```bash
git clone https://github.com/nocobase/NocoCRM.git
cd NocoCRM
pnpm install
pnpm nocobase config init --dialect sqlite
APP_SAMPLE_DATA=true pnpm dev
```

`APP_SAMPLE_DATA=true` adds the sample data on the first start: a sales team with customers, deals, tasks, approvals, mail and conversations, in the installation's default language: Simplified Chinese when that language is Chinese, English otherwise. It is added once, and later starts leave it as it is; start without it when you start for real, on a new database.

The default language is English. To make it Simplified Chinese, set `i18n.defaultLocale: zh-CN` in `config.yml` before the first start; putting `APP_DEFAULT_LOCALE=zh-CN` before the command does the same for that start only. Each person can also switch their own language in the account menu.

### 2. Sign in

With Docker, open the address the installer prints when it finishes and sign in with the account and password it shows. Otherwise, open the `Local:` address `pnpm dev` prints, normally `http://127.0.0.1:13000/main/`, and sign in as `nocobase` with the password `admin123`.

### 3. Set up an AI model

Add a model service with its key in **Settings → AI → Model services**, such as DeepSeek, OpenAI, Claude, Gemini or Qwen. The assistant and the agents need it; everything else works without it.

The [NocoCRM documentation](https://docs.nocobase.com/apps/crm/) covers the first steps, the demo data, roles, the agents, mail, WhatsApp and the settings.

For production, see [Deploy to a server](https://docs.nocobase.com/apps/crm/get-started#install); to change the code or move to a newer version, see [Development](https://docs.nocobase.com/apps/crm/development) and [Upgrading](https://docs.nocobase.com/apps/crm/upgrading).

## License

NocoCRM is built on NocoBase and released under the [NocoBase License](LICENSE.txt).
