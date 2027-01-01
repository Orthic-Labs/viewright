[English](../../README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> このページは翻訳です。[英語版の README](../../README.md) と内容が異なる場合は、英語版が最新です。

# ViewRight

**ひとつのウィンドウで、あらゆる文書を。** Markdown、Word、PDF、HTML、画像、テキストファイルを開いて編集し、検索できる、ローカルファーストのデスクトップアプリです。Windows と macOS に対応しています。アカウントもクラウドも不要です。

![ViewRight: ひとつのウィンドウで、あらゆる文書を](../../docs/launch/assets/viewright-banner.png)

[Web サイト](https://viewright.cc) · [ダウンロード](https://viewright.cc/downloads/) · [機能の詳細](../../docs/FEATURES.md) · [変更履歴](../../CHANGELOG.md) · [コントリビューション](../../CONTRIBUTING.md)

> **配布中のダウンロード版はこのソースより古く、できることも少なくなっています。** たとえば、[ダウンロードページ](https://viewright.cc/downloads/)では PDF は読み取り専用とされています。下の表は、ここにあるソース（バージョン 0.1.167）について説明したものです。

## 開けるファイル

| 形式 | できること |
|---|---|
| Markdown、MDX | デザインされたページとして閲覧。ページ上またはソースで編集 |
| Word (DOCX) | 閲覧と編集。コメント、変更履歴、ヘッダーとフッターも表示（編集は実験的機能） |
| PDF | 既存テキストの編集、テキストの追加、ハイライト、手書き、スタンプ、フォームへの入力、署名、ページの並べ替えと抽出、スキャンしたページの OCR |
| HTML | インタラクティブなプレビューまたはスクリプト無効のプレビュー、ブロック編集、ソース |
| 画像（PNG、JPEG、WebP、GIF、BMP、SVG、AVIF、ICO、HEIC、TIFF） | 表示とフォルダー内のページ送り。トリミング、回転、調整、サイズ変更、テキストの追加、書き出し |
| テキストとコード（TXT、JSON、YAML、CSV、ログ、TS、Python、SQL など） | プレーンテキストとして編集。CSV は表、JSON はツリーで表示、コードは色分けと折りたたみに対応 |
| Web アドレス | Web ページやローカルの開発サーバーをサンドボックス化されたタブで表示 |

## 主な特長

- **文書として読める Markdown。** コールアウト、手順リスト、比較、FAQ をコンポーネントとして表示します。表、脚注、アウトライン、コードハイライト (Shiki)、数式 (KaTeX)、図 (Mermaid) にも対応しています。ページとソースを左右に並べて表示できます。
- **どこでも同じ検索バー。** すべての形式で同じショートカットが使え、開いているタブ全体や、フォルダー内のテキストファイルもまとめて検索できます。
- **複数のファイルを同時に扱うための設計。** タブ、2 つの文書の並列表示、ファイルやフォルダーのピン留めに加え、未保存の下書きも元に戻すセッション復元を備えています。
- **コマンドパレット**（Ctrl/Cmd+Shift+P）、ライトテーマとダークテーマ、9 色のアクセントカラー。
- **コマンドライン。** `viewright-cli info <file>` はファイルの情報を表示し、`viewright-cli open <file>` はファイルをアプリで開きます。`viewright-cli contract --json` は、スクリプトやエージェント向けにこの 2 つのコマンドの仕様を出力します。
- **小さなダウンロードサイズ。** [Tauri](https://tauri.app) で構築しているため、ブラウザーを同梱せず、システムの Web ビュー（macOS では WebKit、Windows では WebView2）を使います。

## まだできないこと

- PDF: 段落のリフロー、ページの挿入、画像やベクターオブジェクトの編集、右から左へ書く文字や複雑な文字体系のテキストシェーピングには対応していません。
- DOCX: 実務で使われる複雑なファイルについては、信頼して使えるようになるまでに、さらにテストが必要です。
- Linux 版、iOS 版、Android 版はありません。

## プライバシー

文書はお使いのコンピューターから外に出ません。アカウントも、アナリティクスも、テレメトリもありません。アプリが読み取れるのは、ユーザーが開いたもの、または選んだものだけで、すべてのパスを Rust 側で検査します。任意で使える診断ログはデバイス内にとどまり、設定でオフにできます。

アプリがネットワークを使うのは、次の場合だけです。

- 更新の確認。ユーザーが実行したとき（有効にした場合は起動時にも）
- ユーザーが指定した Web コンテンツ。「URL を開く」、文書内でたどったリンク、開いた Markdown や HTML に含まれるリモートリソース（Markdown のリモート画像は、許可するまでブロックされます）
- Windows で Microsoft の WebView2 が入っていない場合の、インストール中のダウンロード

## インストール

[viewright.cc/downloads](https://viewright.cc/downloads/) からダウンロードしてください。各インストーラーのバージョンと SHA-256 は、このページに記載しています。

- **Windows:** Windows 10 と 11 向けの x64 インストーラー。署名済みです。
- **macOS:** DMG。署名済み、公証済みです。

## 無料のオープンソース

アプリは全機能を無料で使え、アップデートもすべて無料です。ライセンスの購入も、試用期間も、機能制限も、アカウントもありません。

## ソースからのビルド

**クリーンな状態でクローンしても、まだビルドできません。** 固定している [RightKit](https://github.com/bogusyogi/rightkit) のバージョンの一部が公開されていないためです。残っている作業は [state.md](../../state.md) に記載しています。

必要なものは、Node.js、pnpm 12.29 以降、`rust-toolchain.toml` で指定された Rust ツールチェーン、お使いのシステム向けの [Tauri の前提条件](https://tauri.app/start/prerequisites/)、そして [RustRight](https://github.com/bogusyogi/rustright) のビルドツール `gate` です。

```bash
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit                 # types
pnpm exec biome lint <changed files>   # lint
gate preflight .                       # repository rules, formatting, lockfiles
gate build . --workspace src-tauri --release  # Rust and frontend build
```

動作は、実際のアプリをユーザーの操作の流れに沿って動かすジャーニーテストで検証しています。[docs/TESTING.md](../../docs/TESTING.md) を参照してください。

## 構成

アプリは、Rust のバックエンドの上に React と TypeScript を載せた構成です。ロジックの大部分は [RightKit](https://github.com/bogusyogi/rightkit) にあります。RightKit は、文書エディター、ファイルホスト、アップデート、設定のための Apache-2.0 の共有パッケージ群です。このリポジトリには、画面、スタイル、文言、設定という ViewRight 固有のものを置いています。

| フォルダー | 内容 |
|---|---|
| `src/` | 画面、スタイル、テーマ、文言 |
| `src-tauri/` | Rust バックエンド、コマンドラインツール、Tauri の設定 |
| `qa/` | 実際のアプリを動かすジャーニーテスト |
| `functions/`、`workers/` | アップデートとウェイトリスト用の小さな Cloudflare 関数 |
| `legal/` | プライバシー通知とサードパーティに関する通知 |

## セキュリティ

脆弱性は非公開で報告してください。[SECURITY.md](../../SECURITY.md) を参照してください。

## ライセンス

[Apache License 2.0](../../LICENSE) です。[NOTICE](../../NOTICE) も参照してください。同梱しているサードパーティのコンポーネントには、それぞれのライセンスが適用されます。一覧は[サードパーティに関する通知](../../legal/THIRD_PARTY_NOTICES.md)にあります。ViewRight の名称とロゴは、このライセンスの対象外です。

開発元は [Orthic Labs](https://orthiclabs.com)（Rotten Hand LLC の屋号）です。
