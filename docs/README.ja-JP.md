<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="images/nococrm-logo-dark.svg">
    <img src="images/nococrm-logo.svg" width="240" alt="NocoCRM">
  </picture>
</h1>

<p align="center"><strong>営業チームに、24 時間働くエージェントチームを。</strong></p>

<p align="center">オープンソースの B2B 営業 CRM · NocoBase で構築</p>

<p align="center">
  <a href="../LICENSE.txt"><img src="https://img.shields.io/badge/license-NocoBase-blue" alt="NocoBase License"></a>
  <a href="https://github.com/nocobase/NocoCRM/tags"><img src="https://img.shields.io/github/v/tag/nocobase/NocoCRM?label=version&sort=semver&include_prereleases" alt="version"></a>
  <a href="https://www.nocobase.com"><img src="https://img.shields.io/badge/built%20on-NocoBase-1f6feb" alt="Built on NocoBase"></a>
</p>

<p align="center">
  <a href="https://solutions.nocobase.com/crm/"><strong>オンラインで試す</strong></a> · <a href="https://www.nocobase.com/ja-JP/solution-crm/">公式サイト</a>
</p>

<p align="center">
  <a href="../README.MD">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <strong>日本語</strong> · <a href="README.ko-KR.md">한국어</a> · <a href="README.de-DE.md">Deutsch</a> · <a href="README.fr-FR.md">Français</a> · <a href="README.es-ES.md">Español</a> · <a href="README.pt-BR.md">Português</a> · <a href="README.ru-RU.md">Русский</a> · <a href="README.id-ID.md">Bahasa Indonesia</a> · <a href="README.vi-VN.md">Tiếng Việt</a>
</p>

NocoCRM は [NocoBase](https://www.nocobase.com) で構築されたオープンソースの B2B 営業 CRM です。7 種の営業エージェントを搭載し、メールと WhatsApp に連携します。リードや商談を自動でフォローし、届いたメッセージにすぐ返信し、承認では一緒に検討します。エージェントが提案し、人が判断します。

https://github.com/user-attachments/assets/575c9b19-4437-47a8-9c59-d428f90efa5a

## 機能

- **自動フォローアップ。** 新しいリードや商談、顧客からの返信、タスクの完了、毎朝のチェックをきっかけに、エージェントが経緯をすべて読み、判断・確度・理由を添えて次の一手を受信トレイに届けます。レコードが変わるのは、あなたが採用したときだけです。
- **すべてのチャネルを 1 本のタイムラインに。** メールボックス（Gmail、Microsoft 365、任意の IMAP/SMTP サーバー）は各自が、WhatsApp Business の番号は会社が接続します。メッセージはリードや連絡先に自動でひも付き、返信の下書きはあなた自身のアカウントから送信されます。
- **7 種の営業エージェント。** どのページからでも話せる Sales Expert に加え、バックグラウンドで働くリードのフォローアップ、商談のフォローアップ、承認レビュー、タスクの準備、企業シグナル、フォーム整理。それぞれにトリガー、スキル、実行記録があります。
- **スマート登録。** メール、チャット、名刺を貼り付けると、AI が既存のレコードと照らし合わせてリードや商談にまとめ、あなたが確認してから保存します。新しい会社は名前を入れるだけで、AI がウェブから会社情報を補います。重複したリードは見つけて統合できます。
- **企業の動き。** 毎朝、企業シグナルが、進行中の商談がある会社やウォッチ中の会社のニュースをウェブで探します。資金調達、採用、経営陣の交代、事業の動き、リスクを出典付きで届け、重要な動きがあればその会社の商談のフォローアップが始まります。
- **承認が止まらない。** 承認エージェントが値引きや条件をあなたのルールや過去の判断と照らし合わせ、承認者のために推奨とコメントを下書きします。
- **営業サイクル全体を。** リード、会社、連絡先、商談、タスク、承認、レポート。商談ボード、タスクカレンダー、すべてのレコードを横断する検索（⌘K / Ctrl+K）を備え、ロールに応じた権限はサーバーがレコードごとに適用します。
- **自由にカスタマイズ。** 価格、値引きの上限、フォローの頻度を業務ガイダンスに平易な文章で書けば、すべてのエージェントがそれに従います。各エージェントの進め方は編集できるスキルです。ソースコードは公開されているので、それ以外はコーディングエージェントに変更させられます。
- **セルフホスト。** データは自社のサーバーに置いたまま、モデルも自由に選べます：DeepSeek、OpenAI、Claude、Gemini、Qwen など。

## クイックスタート

まずは見てみたい方は[オンラインで試す](https://solutions.nocobase.com/crm/)：デモアカウントでログインした状態で開き、データはすべて架空のものです。

### 1. インストール

**Docker でインストール。** Docker が入った Linux、macOS、Windows（WSL 内）なら、コマンド 1 つで NocoCRM を PostgreSQL と一緒に起動できます。ファイルはすべて `~/.nococrm` に置かれます。

```bash
curl -fsSL https://raw.githubusercontent.com/nocobase/NocoCRM/main/scripts/get-nococrm/install.sh | sh
```

サンプルデータ付きで試すには：

```bash
curl -fsSL https://raw.githubusercontent.com/nocobase/NocoCRM/main/scripts/get-nococrm/install.sh | sh -s -- --sample-data
```

ほかのオプションも `sh -s --` の後ろに付けます。同じコマンドをもう一度実行すると、データをバックアップしてから最新リリースに更新します。その他のオプションは `--help` で確認できます。インストーラーは英語（`--lang zh-CN` なら簡体字中国語）で表示され、NocoCRM もその言語で起動します。各ユーザーはアカウントメニューで日本語に切り替えられます。

**コーディングエージェントでインストール。** ソースコードを入手するいちばん簡単な方法です。NocoCRM を置くフォルダで Claude Code、Codex または Cursor を開き、次のどちらかを伝えます。

サンプルデータ付きで試すには：

```text
https://github.com/nocobase/NocoCRM から NocoCRM をインストールし、サンプルデータ付きで起動してください。サンプルデータには日本語版がないため、既定の言語は英語のままにしてください。AGENTS.md と README に従ってください。
```

本番で使うには、サンプルデータを入れずに新しいデータベースで：

```text
https://github.com/nocobase/NocoCRM から NocoCRM をインストールし、既定の言語を日本語にして、サンプルデータなしで起動してください。AGENTS.md と README に従ってください。
```

**手動でインストール。** Node.js 24 以降と pnpm 11（`corepack enable`）が必要です。データは既定で SQLite ファイルに保存されます。PostgreSQL と MySQL も使えます。

```bash
git clone https://github.com/nocobase/NocoCRM.git
cd NocoCRM
pnpm install
pnpm nocobase config init --dialect sqlite
APP_DEFAULT_LOCALE=ja-JP APP_SAMPLE_DATA=true pnpm dev
```

`APP_DEFAULT_LOCALE=ja-JP` は既定の言語を日本語に設定し、`APP_SAMPLE_DATA=true` は初回起動時にサンプルデータを追加します。顧客、商談、タスク、承認、メール、会話を持つ営業チームです。サンプルデータは、既定の言語が中国語なら簡体字中国語、それ以外なら英語になります。追加されるのは一度だけで、その後の起動では変更されません。本番運用を始めるときは新しいデータベースを使い、`APP_SAMPLE_DATA` を付けずに起動します。

この設定がなければ既定の言語は英語です。`APP_DEFAULT_LOCALE` はその起動にだけ効きます。日本語を既定の言語のままにするには、`config.yml` で `i18n.defaultLocale: ja-JP` を設定します。各ユーザーはアカウントメニューで自分の言語を切り替えることもできます。

### 2. サインイン

Docker でインストールした場合は、インストーラーが最後に表示するアドレスを開き、表示されたアカウントとパスワードでサインインします。それ以外の場合は、`pnpm dev` が表示する `Local:` のアドレス（通常は `http://127.0.0.1:13000/main/`）を開き、ユーザー名 `nocobase`、パスワード `admin123` でサインインします。

### 3. AI モデルを設定

**設定 → AI → モデル** で、DeepSeek、OpenAI、Claude、Gemini、Qwen などのモデルサービスをキーとともに追加します。アシスタントとエージェントに必要です。それ以外の機能はなくても動きます。

[NocoCRM のドキュメント](https://docs.nocobase.com/ja-JP/apps/crm/)では、最初の手順、デモデータ、ロール、Agent、メール、WhatsApp、設定を説明しています。

本番環境へのデプロイは[サーバーにデプロイする](https://docs.nocobase.com/ja-JP/apps/crm/get-started#インストール)、コードの変更や新しいバージョンへの更新は[開発](https://docs.nocobase.com/ja-JP/apps/crm/development)と[アップグレード](https://docs.nocobase.com/ja-JP/apps/crm/upgrading)を参照してください。

## ライセンス

NocoCRM は NocoBase で構築され、[NocoBase ライセンス](../LICENSE.txt)で公開されています。
