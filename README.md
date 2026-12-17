# slide-template-engine

デザイナーが作った PowerPoint テンプレートに、AI が原稿を流し込んでスライドを自動生成する仕組み（内藤さんとの共同開発）。

- 要件定義書：[docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)
- 判断の記録：[docs/DECISIONS.md](docs/DECISIONS.md)
- デザイナー向けのテンプレートの作り方：[docs/TEMPLATE_GUIDE.md](docs/TEMPLATE_GUIDE.md)
- 先方資料：`docs/source/`（デザインルール docx、テンプレート見本 PDF）

## 流れ

```
原稿 ─► A段 ページ割り（AI）─► B段 型の選択と欄の文言（AI＋実フォントで測る）─► 設計図 deck-plan.json
     ─► C段 写真（支給の写真を割り当て、足りない分を生成・モノクロ・乗算）
     ─► D段 組み立て（見本スライドを複製し、名前の付いた図形の文字と写真だけ差し替え）
     ─► E段 検査・描画・見た目の採点・指摘のあったページだけ作り直し
     ─► out/<実行ID>/deck.pptx・deck.pdf・pages/*.png・report.md・report.json
```

## 使い方

```bash
npm ci
docker build -f docker/render/Dockerfile -t slidegen-render:phase0 .   # 描画用（初回だけ）

# テンプレートから型カタログを作る（欄ごとに何字入るか）
npx tsx src/cli.ts catalog --template templates/provisional.pptx

# 原稿から資料を作る（--ai anthropic は ANTHROPIC_API_KEY、写真の生成は OPENAI_API_KEY を使う）
npx tsx src/cli.ts build --template templates/provisional.pptx --input samples/manuscript-02-standard.md --slides 10 --ai anthropic

npx tsx src/cli.ts build --resume out/<実行ID>     # 途中で止まったら続きから
npx tsx src/cli.ts check out/<実行ID>              # 検査だけやり直す

# 配色だけを差し替えたテンプレートを作る
npx tsx src/cli.ts theme --template templates/provisional.pptx --out templates/provisional-green.pptx --set accent1=1E8C4E,accent2=E5508A
```

- 設定は `templates/<名前>.config.json`（字体のファイル・強調の書式・写真の加工・AI のモデル・検査の決め）。
- 試験：`npx vitest run`（描画の試験には Docker が要る）／型：`npm run typecheck`

## アプリ（先方が使う画面）

```bash
npm run app:build      # 画面を組む（初回と画面を直したとき）
npm run app            # http://127.0.0.1:8787 を開く
```

- 「設定」で Claude の鍵（必須）と OpenAI の鍵（写真を作るとき）を入れる。資料・設定は `data/` に置く（版管理しない）。
- 箱で動かす：`docker build -f docker/app/Dockerfile -t slidegen-app .` → `docker run -p 8787:8787 -v slidegen-data:/data -e SLIDEGEN_PASSWORD=… -e SLIDEGEN_HOSTS=<公開に使う名前> slidegen-app`（パスワード無しでは起動しない。SLIDEGEN_HOSTS 以外の宛先と、別のサイトからの操作は断る）
- URL で見せる（費用0・アカウント不要）：`bash scripts/share.sh start` → この PC のアプリを Cloudflare の一時トンネルで `https://…trycloudflare.com` に出す。既定はパスワードあり（ユーザー名 `slidegen`・パスワード `data/share/password`）。外すときだけ `SHARE_NO_PASSWORD=1` を付ける（URL を知っていれば誰でも作成・削除・設定変更ができる）。URL は起動のたびに変わり、この PC が止まると開けない（試してもらう間だけの形。先方の環境が決まったら箱で動かす）。`status`・`stop` もある
- 作りの説明は docs/DECISIONS.md の D-038。

## Alibaba Cloud（apps.ikemen.ltd）への移行

Render（サービス名 slidegen-studio）から、会社の Alibaba Cloud の載せ場へ移す準備。公開先は **https://slidegen-studio.apps.ikemen.ltd**。main に入れて CI（`.github/workflows/ci.yml`）が通ると載る。Render 側の `docker/app/Dockerfile` はそのまま使う（直下に複製しない）。

- 札：`ikemen-app.toml`（name＝slidegen-studio・memory＝1024m・health＝/health・dockerfile＝docker/app/Dockerfile・context＝.）
- 入れ物：`compose.yaml`（PORT=8080・HOST=0.0.0.0・SLIDEGEN_DATA=/data、名前つきの置き場 slidegen-data を /data に）
- 具合の道：`/health`（パスワードと宛先の検査の手前で "ok" だけを返す。`src/app/server.ts`）
- 古い組み立て（DOCKER_BUILDKIT=0）は `docker/app/Dockerfile.dockerignore` を読まず直下の `.dockerignore` だけを使うので、両方を同じ中身にしてある（片方を直したらもう片方も）
- 手元で compose を試す時は、版管理しない `compose.override.yaml` に SLIDEGEN_PASSWORD などを書いて `docker compose up --build`

箱の env ファイル（`/etc/ikemen-apps/env/slidegen-studio.env`）に入れる環境変数（値はリポジトリに書かない）：

- `SLIDEGEN_PASSWORD`：画面と API のパスワード（無いと起動しない）
- `SLIDEGEN_USER`：パスワードの利用者名（既定 slidegen）
- `SLIDEGEN_HOSTS`：**新しい名前 `slidegen-studio.apps.ikemen.ltd` を入れる必要がある**（入れないと画面が 421 で開けない。移行の間は Render の名前とカンマで並べてよい）
- `SLIDEGEN_DATA`：/data（compose で指定済み。変えない）

移す前に相談すること：

- **/data のディスクの移し方と、移行中の更新の扱い**：runs（作った資料）・cache（見本の描画）・settings.json を Render のディスクから名前つきの置き場へ写す。写している間に Render 側で作られた資料をどうするか（止める時間を決める・差分を写し直す）
- **LibreOffice の重さ**：描画で soffice を起こすので memory は上限の 1024m。同時に何人も描くと足りない恐れ。箱の登録表の memory も 1024m にする
- **裏で動く生成処理**：資料の作成はサーバーの中で裏で動く（作成中に版を入れ替えると止まり、次の起動で「続きから」になる）。main に入れる時間帯をどうするか
- **API キーの置き方**：Claude・OpenAI の鍵は画面から入れて `/data/settings.json`（権限 600）に保存する方式。秘密は箱の env ファイルに置くという載せ場の方針とどう合わせるか（このままにするか、env から読む形に変えるか）
