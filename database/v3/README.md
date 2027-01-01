# LAS 3.0 の登録環境

旧サイトのデータはコピーも削除もしない。新規プロジェクトに旧版の supabase/migrations は適用しない。/v3 で本人確認、研究室参加、招待管理、テーマ選択、入退室を行う。

## 適用するSQLの選び方

| 環境 | 手順 |
|---|---|
| 025まで適用済み | 026_research.sql を実行する。 |
| 024まで適用済み | 025_operation_titles.sql → 026_research.sql を実行する。 |
| 023まで適用済み | 024_collection_titles.sql → 025_operation_titles.sql → 026_research.sql を実行する。 |
| 022まで適用済み | 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql → 026_research.sql を実行する。 |
| 021まで適用済み | 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql → 026_research.sql を実行する。|
| 020まで適用済み | 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql → 026_research.sql を実行する。|
| 019まで適用済み | 020_claim_gifts.sql → 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql → 026_research.sql を実行する。|
| 018まで適用済み | 019_title_history.sql → 020_claim_gifts.sql → 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql → 026_research.sql を実行する。|
| 017まで適用済み | 018_titles.sql → 019_title_history.sql → 020_claim_gifts.sql → 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql → 026_research.sql を実行する。|
| 016まで適用済み | 017_member_stats.sql → 018_titles.sql → 019_title_history.sql → 020_claim_gifts.sql → 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql → 026_research.sql を実行する。|
| 015まで適用済み | 016_community.sql の後に 017_member_stats.sql → 018_titles.sql → 019_title_history.sql → 020_claim_gifts.sql → 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql → 026_research.sql を実行する。|
| 014まで適用済み | 015_ranking.sql → 016_community.sql → 017_member_stats.sql → 018_titles.sql → 019_title_history.sql → 020_claim_gifts.sql → 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql の順に実行する。 |
| 013まで適用済み | 014_personal.sql → 015_ranking.sql → 016_community.sql → 017_member_stats.sql → 018_titles.sql → 019_title_history.sql → 020_claim_gifts.sql → 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql の順に実行する。 |
| 012まで適用済み | 013_grant_reason.sql → 014_personal.sql → 015_ranking.sql → 016_community.sql → 017_member_stats.sql → 018_titles.sql → 019_title_history.sql → 020_claim_gifts.sql → 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql の順に実行する。 |
| その他の既存環境 | 最後に適用した番号を確認し、未適用分のみ番号順に実行する。 |
| 新規の空のSupabaseプロジェクト | bootstrap_013.sql を全文1回実行し、その後 014_personal.sql → 015_ranking.sql → 016_community.sql → 017_member_stats.sql → 018_titles.sql → 019_title_history.sql → 020_claim_gifts.sql → 021_admin_visibility.sql → 022_scheduled_delivery.sql → 023_lab_trio.sql → 024_collection_titles.sql → 025_operation_titles.sql を適用する。 |

010_checkout_schedule.sql はどの環境でも任意。通知用の本番設定が完了した後に「退室確認と時刻修正」の手順に沿って設定する。
初期構築用SQLは001〜009・011〜013を1つのトランザクションにまとめている。las スキーマが既にある場合は開始時に中止する。エラー時に既存スキーマを削除しない。
001〜013のファイルは履歴として現在の場所に残す。過去のSQLや生成済みファイルへの直接の追記は避け、機能変更は014以降の新しい番号付きSQLにする。

## 新しい Supabase プロジェクト

1. 空のプロジェクトの SQL Editor で [bootstrap_013.sql](bootstrap_013.sql) を先頭から末尾の commit; まで実行する。既定では招待は停止中。
2. 旧版の Before User Created フック public.las_before_signup は使用しない。メール認証のみ有効にし、新規登録・メール確認を有効、匿名認証を無効にする。OTPは8桁。メールのテンプレートは Magic Link と Confirm signup の両方に「認証コードは {{ .Token }} です」を入れる。メール送信用にカスタムSMTPを設定する。
3. .env.local と Vercel の Preview に下記の変数を追加し、開発サーバーを再起動または再デプロイする。既存の変数は維持する。secret や service_role キーは使用しない。

```dotenv
NEXT_PUBLIC_V3_SUPABASE_URL=https://新プロジェクトID.supabase.co
NEXT_PUBLIC_V3_SUPABASE_PUBLISHABLE_KEY=新プロジェクトの公開用キー
```

## 初代管理者のみ

/v3 で本人のメールを認証し、プロフィール登録画面で待機する。新プロジェクトの Authentication → Users で認証済みメールとUUIDを確認する。プロジェクト管理者が以下のUUIDと表示名を実際の値に置換してSQL Editorで実行する。初代管理者以外は共通コードで参加する。

```sql
insert into las.profiles(user_id,nickname,is_admin)
select id,'表示名',true
from auth.users
where id='本人のUUID'::uuid
  and email_confirmed_at is not null
  and not exists(select 1 from las.profiles where is_admin)
returning user_id;
```

1行追加されたことを確認し、/v3 を再読み込みする。管理者ページで「発行する」を押し、表示されたコードを研究室内でのみ共有する。再発行時には旧コードが即時失効する。無効化は新規参加だけを停止し、既存メンバーには影響しない。年度ごとに管理者が手動で更新する。

## 検証と次の開発

リポジトリのルートから次を実行する。実DBには接続しない。初期構築版と順次適用版の比較、既存機能の回帰テストを行う。

```sh
# Node.js 24、依存関係は npm ci で導入
npm run check:v3
```

初期構築版の再生成には node database/v3/build-bootstrap.mjs を使う。対象は013時点に固定している。

- 検証環境で初回登録、再ログイン、管理者と一般メンバーの画面、招待の更新・停止、大学外メールでの登録、未認証メールの拒否を確認する。
- メール認証のみで作成される auth.users と、招待確認後の las.profiles を区別する。今後の打刻・報酬も必ず verified_id とプロフィールの存在をDB側で確認する。表示名から管理権限を判定しない。
- ガチャは新環境の打刻から報酬を計算し、抽選履歴・相棒・称号を las.players に保存する。旧データの移行は不要。従来のトップページと個人ページは旧接続先を使うため、新環境の運用開始までは分離を維持する。

## 機能ごとの補足

以下の番号付きSQLの適用指示は個別に更新する場合のみ。初期構築版を使った場合、010以外の001〜013を再実行しない。

## 退室忘れ通知

006 適用後に 007_reminders.sql を一度実行する。テスト時も同じディレクトリにコピーする。
Vercel の Production に .env.push.local の3変数をインポートし、V3のSupabaseプロジェクトのSecret keyを V3_SUPABASE_SECRET_KEY として追加する。
秘密鍵は公開・コミットしない。鍵を変えると登録済み端末の再登録が必要になる。
本番デプロイ後に設定で端末ごとにオンにする。ログアウトでその端末の購読を解除する。
009 適用後の Vercel Cron は UTC 12時・23時（日本時間21時台・翌朝8時台）に在室中の登録端末を抽出する。
自動退室や位置情報取得は行わない。通知の有効時間は15分。重複を避けるため失敗時も同じ確認分は再送しない。

## 月間記録

007_reminders.sql の後に 008_records.sql を一度実行する。通知配信の鍵は記録の閲覧・編集には不要。
テスト時は 001〜009 と test.mjs を一緒にコピーする。日別集計は Node 24 で node tests/records.mjs を実行する。
本人が入退室の組を修正できる。未退室は終了時刻なしで、期間が重なる場合は保存しない。
日本時間の午前0時で日別に分け、当月の在室日数を平均の分母とする。在室中も集計に含める。
修正後は研究石・確定券・称号の条件を再計算する。既得キャラは維持し、使用済み分が獲得分を超える場合は残高を0と表示し、以後の獲得分から差し引く。

## 退室確認と時刻修正

1. 008 の適用後に 009_checkout.sql を実行する。ホームでは入室から12時間、21時、日付をまたいだ翌朝8時を確認のきっかけとする。最新の確認時点まで「まだ在室中」で解除できる。時刻はすべて日本時間。
2. 在室中はいつでも「退室を忘れた方はこちら」から退室日時を入力できる。退室がすでに記録された場合は記録タブで修正する。
3. 端末への配信は「退室忘れ通知」の環境変数と本番デプロイ、端末ごとの通知許可が必要。Vercel Cron は21時台と翌朝8時台に配信対象を確認する。
4. 入室12時間後のバックグラウンド通知には、さらにSupabase Vault に las_origin（本番の https:// から始まるオリジンのみ。パス・末尾スラッシュなし）と las_cron_secret（Vercel の CRON_SECRET と同じ値）を登録する。秘密値はSQL本文やGitに書かない。
5. その後に限り、ホスト版Supabaseで 010_checkout_schedule.sql を実行する。10分間隔で対象を確認し、対象がいるときのみ配信APIを呼ぶ。停止は select cron.unschedule('las-checkout'); で行う。Vercel と同時実行されても同じ確認分は二重取得しない。

## 管理画面
009 適用後に 011_admin.sql を実行する。010 は通知専用で、管理画面には不要。
設定の「研究室の管理画面」は管理者のみ利用可能。一般メンバーと未登録者はDB側でも拒否する。
月単位の集計は日本時間で、在室中のセッションを含む。曜日・時間帯別の平均人数は該当枠の延べ在室秒数を経過済みの枠の秒数で割る。
CSVは検索条件によらず選択月の全員分を出力する。番号は同名の判別用であり、認証や更新操作には使わない。
テストは001〜009と011・012をtest.mjsと同じ場所に置く。

## メンバー管理
011 適用済みのV3で 012_management.sql を一度実行する。010 は通知専用で省略可能。
設定 → 研究室の管理画面で対象者の行を選び、番号と名前を確認する。自分の権限変更・利用停止は不可。
停止前に管理者権限を解除し、在室中の場合は退室時刻を本人に確認して修正する。利用停止はLASへのアクセスを止め、通知購読を解除する。過去の記録やキャラクターは残る。復帰後の通知登録は本人が再度行う。
管理者の打刻修正、権限変更、停止・復帰、研究石付与の履歴は las.management_log に記録する。研究石の残高はこの表を参照するため行を削除しない。
研究石の一括配布では停止中の人を除く。全員選択は管理者自身を含む。確認画面からの再試行には同じリクエストIDを使う。応答が不明のまま画面を閉じた場合は再配布前に管理ログで結果を確認する。

## 研究石の配布理由
012 の後に 013_grant_reason.sql を実行する。テスト用ディレクトリにも 013 を追加する。
配布理由は任意。管理画面の配布履歴から管理者だけが最新30件を確認できる。以前の配布や空欄は「理由未記入」と表示する。

## 個人設定・年間記録
013 の後に 014_personal.sql を一度適用する。初期構築版の013は変更しない。
設定で表示名とプッシュ通知の種類を変更できる。チェック項目はアカウント単位で、通知の受信許可は端末ごと。アプリ内の確認は通知設定によらず継続する。
記録 → 年間レポートで年内の各月と前年12月を比較する。月ごとの在室日数は日本時間の日付で数え、滞在中の時間も含む。
ログインボーナスはその日の初回入室時に表示する。配布計算自体は従来のまま。

## 週間・月間ランキング
014 の後に 015_ranking.sql を一度適用する。期間は日本時間、月曜開始・毎月1日開始。適用時の週・月の初日から報酬対象。導入前の期間は報酬なしで閲覧できる。
合計秒数を期間ごとに合算後、分未満を切り捨てる。1分以上の利用可能なメンバーを対象に同順位は同額とする。1〜5位の研究石は週間30・20・15・10・5個、月間100・70・50・30・10個。
期間終了後、ガチャ情報またはランキングの取得時に全員分を確定する。期間をまたいで退室も境界後の在室確認もない記録がある場合、その期間は本人による確認か打刻修正まで保留する。確定済みの集計は後の打刻修正で更新しない。
月間1〜3位の称号は対象月の翌月のみ。連続2か月の同一順位（上位3位）、連続TOP3、連続TOP5はそれぞれ永久称号。確定が翌々月以降に遅れた場合でも限定称号の期限は延長しない。追加の定期実行設定は不要。

## 無料運用と復元の確認

- [Vercel Hobby](https://vercel.com/docs/cron-jobs/usage-and-pricing) では各ジョブは1日1回まで。vercel.json の2本は日本時間の朝8時台と夜9時台が目安。分単位の定時配信は前提にしない。010の追加ジョブは別管理で、同じ通知を二重に設定しない。
- [Supabase Free](https://supabase.com/docs/guides/platform/backups) は定期的な外部保存を行う。週1回とSQL更新前を推奨。SupabaseのUsageとメール送信サービスの残量も確認する。
- [公式の移行手順](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) に沿い、書き込みを止めてから CLI の db dump で roles.sql、schema.sql、data.sql を取得する。接続先と適用済み番号、取得日時を記録し、認証情報・打刻を含むファイルはリポジトリ外の暗号化された管理者専用領域に保管する。
- 復元テストには空の別プロジェクトを用意し、通知ジョブと外部送信を停止する。bootstrap は実行しない。必要な拡張を確認し、公式手順の psql でロール、スキーマ、データの順に単一トランザクションで復元する。認証設定・SMTP・環境変数は別途確認する。
- auth.users と las.profiles の対応、las.punches の件数・最終時刻、研究石残高、ランキング、管理権限を元環境と照合する。確認が終わるまで接続先を切り替えない。

### 公開前の設定確認

- ローカルでは npm run env:v3 で接続先と公開キー、npm run env:v3 -- --push で通知設定も確認する。.env.local と .env.push.local の値は表示しない。Vercel の設定はローカルと別に管理する。
- Vercel 上の環境変数だけを検査する場合は node scripts/check-v3-env.mjs --push をその環境で実行する。通知を使わないプレビューでは --push を省く。値の存在確認だけではメール配信・通知の成功は保証できない。
- 2端末で同じメンバーのホームを開き、片方で入室し、もう片方で古い状態から入室を押す。最新状態が表示され、履歴が1件だけ増えたことを確認する。退室も同様に確認する。テスト用アカウントを使用する。

## 3.1.0

016 は 015 適用済みの環境で実行する。旧配布理由は管理者専用のまま。新しい配布では受取人への本文だけが受信箱に残る。020 適用後の新規ギフトは受信者がメッセージを押した時に一度だけ加算する。以前の自動加算分はそのまま保持する。日次ボーナスは過去の打刻を含め、4・8・12時間で累計5・15・30個に再計算する。相棒の強化は既存の所有数から算出する。

021 は管理者を在室者・メンバー一覧・ランキングから除外する。確定済みの順位と報酬は保持する。管理画面と本人の打刻は変更しない。

022 は予約時に宛先を固定し、配布時刻から受信箱に表示する。既存の受取制を維持する。定期ジョブは不要。

## 3.3.0 — 操作系の隠し称号

024 適用済みの環境で [025_operation_titles.sql](025_operation_titles.sql) を実行する。既存の打刻・研究石・相棒・称号は変更しない。隠し No.35〜60 の26種類を追加し、発見済みの操作だけを本人のアカウントに保存する。未獲得の称号と条件は一般ユーザーの実績には表示しない。RPC はメール認証済みかつ停止されていない登録メンバー本人に限定する。操作の判定はブラウザ側であり、称号のみ（石・券・打刻・管理権限なし）の遊び要素として扱う。

適用後、Preview でロゴ連打、相棒の長押し、スワイプ、隠し端末コマンド、獲得後の実績と装備、再ログイン後の保持を確認してから本番へ反映する。未適用時は隠し操作を保存せず、通常機能は動作する。管理用の全条件は [カタログ](../../docs/catalog.html) に記載する。

## 3.4.0 — 研究ミッションと相棒交換所

025 適用後に [026_research.sql](026_research.sql) を全文実行。RPと天井は導入後の研究石による抽選から集計する。未所持確定券は既存の累計入室日数を含む。交換・券ではRPと天井は変化しない。ミッションは期間中に入室してガチャ画面から受け取る。確定済みランキングの報酬は変更しない。
