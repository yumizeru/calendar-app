# Cairn iOS アプリ

既存の Web アプリ（リポジトリ直下の HTML / JS / CSS）はそのまま残し、同じ画面とデータを iPhone アプリとして包んでいます。中身は Capacitor の WKWebView です。

## 必要なもの

- macOS と Xcode 27 以降
- Node.js 24 以降
- 起動画面を作り直すときだけ Python の Pillow（`python3 -m pip install pillow`）

ホーム画面の表示名は `Cairn` です。`capacitor.config.json` の `appName` と `Info.plist` の `CFBundleDisplayName` を同じ名前にしています。Bundle ID は `jp.hibilog.app` のままです。

ホーム画面のアイコンは `ios/App/App/Assets.xcassets/AppIcon.appiconset/` にあります。通常表示は `cairn-icon-light.png`、ダークモードは `cairn-icon-dark.png` です。

Apple アカウントや署名の変更は、シミュレータで動かすだけなら不要です。

## ビルドしてシミュレータで動かす

```bash
npm install
npm run sync
open ios/App/App.xcodeproj
```

Xcode で iPhone シミュレータを選び、実行します。コマンドだけでも動かせます。

```bash
npm run sync
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 18 Pro' build
```

Web のファイルを直したら、もう一度 `npm run sync` してください。`www/` と `ios/App/App/public/` はコピー結果なので、直接編集しません。

## 実機の iPhone に入れるとき

1. 自分の Apple ID で Xcode にサインインする（Xcode → Settings → Accounts）
2. `ios/App/App.xcodeproj` を開き、App ターゲットの Signing & Capabilities で自分の Team を選ぶ
3. Bundle Identifier が他のアプリと重なる場合は、自分用の ID に変える（初期値は `jp.hibilog.app`）
4. iPhone を Mac につなぎ、実行する
5. 無料の Apple ID だと、入れたアプリはおよそ 7 日で起動できなくなるので、そのときは Xcode から入れ直す
6. App Store や TestFlight に出す場合は、有料の Apple Developer Program が必要

このリポジトリでは、配布用の署名や証明書は設定していません。App Store 提出までの残作業は `docs/app-store-release.md` を見てください。

## データの引き継ぎ

iOS アプリの保存場所は Safari やホーム画面の Web アプリとは別です。今までの予定を使うときは、Web 版で「設定」→「データの管理」→「書き出す」で保存し、iOS アプリの同じ画面から「読み込む」か、「アカウントと同期」で同じメールアドレスにログインしてください。
