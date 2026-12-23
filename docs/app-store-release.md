# Cairn を App Store に出すまでの手順

この文書は、リポジトリに入れた変更のあと、手元で行う作業をまとめたものです。表示名は `Cairn`、Bundle ID は `jp.hibilog.app` です。Web 版の名前は「ひびログ」です。

## 1. アカウント削除用のサーバー機能を公開する

アプリは公開キーしか持たないので、アカウント削除は Edge Function で行います。まだ公開していない状態で削除ボタンを押すと、成功したようには表示せず、日本語で「まだ公開されていません」と出ます。

1. [Supabase](https://supabase.com/dashboard) で、このアプリのプロジェクトを開く
2. これまでどおり `supabase/schema.sql`、`supabase/shared.sql`、`supabase/batch2.sql`、`supabase/batch4.sql` を実行済みか確認する
3. SQL Editor で `supabase/delete-account.sql` を実行し、関連テーブルが `cascade` または `set null` になっていることを確認する
4. Edge Functions で新しい関数を作る
   - 関数名: `delete-account`
   - 本体: `supabase/functions/delete-account/index.ts` の内容
5. JWT の検証をオンにする（ログイン中の本人だけが呼べるようにする）
6. 関数をデプロイする
7. テスト用アカウントでアプリにログインし、「設定」→「アカウントと同期」→「アカウントを削除」が成功することを確認する
8. 同じメールアドレスでログインできなくなっていること、Authentication のユーザー一覧から消えていることを確認する

関数を CLI で出す場合の例:

```bash
supabase functions deploy delete-account --project-ref <プロジェクトの ref>
```

`<プロジェクトの ref>` はダッシュボードの URL から確認してください。この文書には秘密鍵を書きません。

削除されるもの:

- Auth のユーザー（メールアドレス）
- `user_data`（予定・習慣・ToDo・日記など）
- `user_backups`、`reminders`、`push_subscriptions`、`widget_tokens`
- `notify_queue`、`morning_sent`
- 共有カレンダーへの参加。自分が所有者の共有カレンダーは、ほかのメンバーからも消える
- この端末のログイン状態と同期の記録

残るもの:

- 操作した端末に保存されている予定などのデータ（確認画面にも書いてあります）
- ほかの端末に残っているデータ（その端末で同期できなくなります）

## 2. プライバシーポリシーとサポートページ

GitHub Pages の公開 URL は次のとおりです。`main` に入ったあと、Pages の更新を待ちます。

- プライバシーポリシー: https://yumizeru.github.io/calendar-app/privacy.html
- サポート: https://yumizeru.github.io/calendar-app/support.html

App Store Connect の Privacy Policy URL と Support URL に、上の2つを入れます。

両ページの連絡先は、いまは GitHub Issues だけです。

https://github.com/yumizeru/calendar-app/issues

専用のメールアドレスを使う場合は、提出前に `privacy.html` と `support.html` の「専用のメールアドレス」の段落を、実際のアドレスに書き換えてください。架空のアドレスは書かないでください。Issues は公開されるので、個人情報を書かないよう案内しています。

## 3. Apple Developer Program と証明書

シミュレータ確認だけなら不要です。TestFlight と App Store には、有料の Apple Developer Program が必要です。

1. Apple Developer で App ID `jp.hibilog.app` を用意する（未作成なら作成）
2. App Store Connect で同じ Bundle ID のアプリを作る。名前は `Cairn`
3. Xcode の Signing & Capabilities で Team を選ぶ

このリポジトリには配布用の証明書やプロファイルを入れていません。

## 4. Xcode で Archive してアップロードする

```bash
npm install
npm run sync
open ios/App/App.xcodeproj
```

確認すること:

- `Info.plist` の `CFBundleDisplayName` が `Cairn`
- Bundle Identifier が `jp.hibilog.app`
- `capacitor.config.json` に `server.url` が無い（画面はアプリ内のファイルを読む）
- `ios/App/App/PrivacyInfo.xcprivacy` が App ターゲットに入っている
- ライト用 / ダーク用アイコンが `cairn-icon-light.png` と `cairn-icon-dark.png` のまま

Xcode で Any iOS Device を選び、Product → Archive。Organizer から Distribute App → App Store Connect へアップロードします。

輸出コンプライアンスは、HTTPS のみなので `ITSAppUsesNonExemptEncryption` を `false` にしてあります。App Store Connect でも「暗号化を使っていない、または免除対象」として答えられる想定です。独自の暗号を足した場合は見直してください。

## 5. App Store Connect のプライバシー表示

栄養ラベル（Privacy Nutrition Labels）は、提出前に自分で確定してください。コード上、アカウント利用時に扱い得るものは次のとおりです。追跡はしていません。

- メールアドレス（アカウント）
- ユーザーID
- ユーザーが入力した予定・習慣・日記などのコンテンツ
- 天気をオンにしたときの、約1km単位の位置

第三者の広告 SDK、解析 SDK は入れていません。審査用の説明とラベルが食い違わないよう、提出直前のコードと `privacy.html` を見比べてください。

## 6. 審査用のテストアカウント

ログインが必要な機能があるので、審査用のメールアドレスとパスワードを App Store Connect の審査メモに書きます。本番の個人アカウントは使わないでください。

審査メモに書くとよいこと:

- テストアカウントでログインできること
- アカウント削除は「設定」→「アカウントと同期」にあること
- 削除すると元に戻せないこと
- 通知は「設定」→「通知（リマインダー）」→「通知をオンにする」から許可すること
- プライバシーポリシーとサポートの URL

## 7. 提出前の動作確認

- メインのカレンダー画面が開く
- ログイン、ログアウトができる
- アカウント削除の確認画面が出る（サーバー未公開なら、失敗の日本語メッセージが出る）
- プライバシーポリシーとサポートのページが読める
- 通知をオンにしたとき、許可の確認が出る。拒否してもアプリが落ちない
- ホーム画面の表示名が Cairn のまま

## 補足

iOS アプリの通知は、Web Push ではなく端末内のローカル通知です。予約できる件数には上限があるため、近い予定から最大 64 件を登録し、データ変更時とアプリを前面に戻したときに組み直します。Web 版の通知の仕組みは変えていません。
