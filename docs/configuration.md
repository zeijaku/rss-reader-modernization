# 設定項目

## 読込順

Runtime設定は次の順で決まります。

```text
Environment variable > config/local.php > safe default
```

`config/local.php` はPHP arrayをreturnします。Environment variableはHosting control panel、Web server、PHP-FPM、Process manager等で設定します。

このProjectはdotenv libraryを使用せず、`.env` fileを自動読込しません。`config/.env.example` は設定名の一覧です。

## Productionで必ず確認する項目

| Key | Default | 内容 |
|---|---:|---|
| `APP_ENV` | `production` | Productionでは`production`。`testing`はTest用transport等に使用 |
| `APP_DEBUG` | `false` | Productionでは必ず`false` |
| `APP_HASH_KEY` | 空 | 32文字以上。Login identityに使用し、運用開始後は変更しない |
| `REGISTRATION_ENABLED` | `true` | Public registrationを許可するか |
| `DB_DRIVER` | `mysql` | Productionは`mysql` |
| `DB_HOST` | 空 | Database host |
| `DB_PORT` | `3306` | Database port |
| `DB_NAME` | 空 | Database名 |
| `DB_USER` | 空 | Database user |
| `DB_PASSWORD` | 空 | Database password |
| `DB_TABLE_PREFIX` | `ig_` | 1〜40文字。英字または`_`で開始し、英数字と`_`のみ |

新規設置例では `rss_` を使用しますが、Runtimeの後方互換Defaultは `ig_` です。設定を省略せず、実Tableと一致する値を明示してください。

## Log

| Key | Default | 制約 / 補足 |
|---|---:|---|
| `APP_LOG_ENABLED` | `false` | Application access logの有効化 |
| `APP_LOG_PATH` | `var/log/access.log` | `public/` 外の絶対Pathを推奨 |
| `APP_ERROR_LOG_PATH` | `var/log/error.log` | PHP error log。`public/` 外で書込み可能にする |

Logには運用情報が含まれるため、Gitや配布ZIPへ含めません。

## Authentication / Session

| Key | Default | Runtime制約 / 補足 |
|---|---:|---|
| `AUTH_PASSWORD_MIN_LENGTH` | `12` | 最小8 |
| `AUTH_PASSWORD_MAX_LENGTH` | `72` | Minimum以上。Default 72 bytes |
| `SESSION_COOKIE_NAME` | `iguguru_session` | 変更すると既存Browser sessionは継続しない |
| `SESSION_IDLE_TIMEOUT` | `7200` | 最小300秒 |
| `SESSION_ABSOLUTE_TIMEOUT` | `43200` | Idle timeout以上 |
| `AUTH_2FA_PENDING_TIMEOUT` | `300` | Password確認後に2FA入力を完了するまでの秒数。60〜900秒 |
| `AUTH_REMEMBER_2FA_TRUST_SECONDS` | `86400` | Remember Me端末で2FA確認を再利用する秒数。3600〜604800秒 |
| `LOGIN_RATE_WINDOW` | `900` | 最小60秒 |
| `LOGIN_RATE_MAX_PAIR` | `5` | 最小2 |
| `LOGIN_RATE_MAX_IP` | `30` | Pair上限以上 |
| `LOGIN_RATE_BLOCK_SECONDS` | `900` | 最小60秒 |
| `REGISTRATION_RATE_WINDOW` | `900` | Registration IP throttleのWindow。最小60秒 |
| `REGISTRATION_RATE_MAX_IP` | `10` | Window内のIP単位Registration試行上限。最小1 |
| `REGISTRATION_RATE_BLOCK_SECONDS` | `900` | 上限到達後のBlock時間。最小60秒 |

Session fileは `var/session/`、Login throttle stateは `var/security/login-throttle/` に保存します。Registration throttleも同じPrivate security directory内で、Raw IPをFile名へ出さないHMAC keyとして保存します。

## API request boundary

| Key | Default | Runtime制約 / 補足 |
|---|---:|---|
| `APP_API_MAX_REQUEST_BYTES` | `1048576` | APIのApplication-level `Content-Length`上限。65536〜4194304 bytes |

`APP_API_MAX_REQUEST_BYTES`はAuthenticationとCSRF確認後に適用します。通常利用のPOSTを壊さず、認証済みAPIへの過大RequestをHTTP 413で停止するための上限です。PHPは通常POSTをApplication codeより前にParseするため、Hosting側の`post_max_size`やWeb Server request-body limitも別途適切に設定してください。

## Outbound HTTP / SSRF boundary

| Key | Default | Runtime制約 / 補足 |
|---|---:|---|
| `APP_HTTP_CONNECT_TIMEOUT_MS` | `3000` | 最小500ms |
| `APP_HTTP_TIMEOUT_MS` | `8000` | Connect timeout以上 |
| `APP_HTTP_MAX_REDIRECTS` | `3` | 0〜5 |
| `APP_HTTP_MAX_BYTES` | `2097152` | 65536〜8388608 bytes |
| `APP_HTTP_USER_AGENT` | `iGuguru-RSS/1.0 (+Secure-Baseline)` | Feed提供元へ送るUser-Agent |

TimeoutやSize上限を緩めても、private address拒否、redirect再検証、TLS検証は無効になりません。

## Feed cache / Retry

| Key | Default | Runtime制約 / 補足 |
|---|---:|---|
| `APP_FEED_CACHE_ENABLED` | `true` | Server-side Feed cache |
| `APP_FEED_CONDITIONAL_REQUEST_ENABLED` | `true` | ETag / Last-Modified / HTTP 304 |
| `APP_FEED_CACHE_TTL_SECONDS` | `60` | 1〜86400秒 |
| `APP_FEED_CACHE_LOCK_TIMEOUT_MS` | `9000` | 0〜30000ms |
| `APP_FEED_RETRY_ENABLED` | `true` | 一時障害のBackoff |
| `APP_FEED_RETRY_MAX_DELAY_SECONDS` | `3600` | 60〜86400秒 |
| `APP_FEED_STALE_IF_ERROR_ENABLED` | `true` | 一時障害時だけ期限付きstaleを使用 |
| `APP_FEED_STALE_MAX_AGE_SECONDS` | `86400` | TTL以上、最大604800秒 |
| `APP_FEED_ITEM_STATE_RETENTION_DAYS` | `90` | 削除済みFeedのNEW状態を整理する日数。1〜3650日。有効Feedは対象外 |

Cache / Lock / Fetch stateは `var/cache/feed/` に置きます。このPathはRuntimeで固定され、`public/` 外です。


## Mail Widget（V1.34 / V1.35）

Mail WidgetのIMAP受信とSMTP送信は、保存CredentialをServer側の専用鍵で暗号化して扱います。SMTPは465 SSL/TLSまたは587 STARTTLSだけを許可し、TLS peer／hostname検証と既存のpublic-address-only target validationを維持します。

| Key | Default | Runtime制約 / 補足 |
|---|---:|---|
| `APP_MAIL_CREDENTIAL_KEY_ID` | `primary` | Mail Credential envelopeのKey ID |
| `APP_MAIL_CREDENTIAL_KEY_B64` | 空 | 必須。32-byte乱数をBase64化した値。DB／Git／Browserへ出さない |
| `APP_MAIL_IMAP_TIMEOUT_SECONDS` | `5` | IMAP接続／Commandのbounded Timeout |
| `APP_MAIL_SMTP_TIMEOUT_SECONDS` | `5` | SMTP接続／Commandのbounded Timeout |
| `APP_MAIL_GOOGLE_OAUTH_CLIENT_ID` | 空 | Google CloudのWeb application client ID |
| `APP_MAIL_GOOGLE_OAUTH_CLIENT_SECRET` | 空 | Google Cloudのclient secret。Git／Browserへ出さない |
| `APP_MAIL_GOOGLE_OAUTH_REDIRECT_URI` | 空 | Google Cloudへ登録した完全一致のHTTPS callback URL |
| `APP_MAIL_GOOGLE_OAUTH_ALLOWED_EMAIL` | 空 | 任意。自分用運用で接続可能なGmail addressを1件に固定する |

Mail Account保存後にCredential keyを変更・紛失すると、既存IMAP Credentialと個別SMTP Credentialを復号できなくなります。Keyを変更した場合は対象AccountのCredential再入力が必要です。

Gmail OAuth2を使う場合は、Google CloudでOAuth consent screenとWeb application clientを作成し、Authorized redirect URIへ`APP_MAIL_GOOGLE_OAUTH_REDIRECT_URI`と同じURLを登録します。自分用のTesting運用では利用するGoogle AccountをTest userへ登録してください。Mail Widgetの「Gmailを接続」から同意すると、refresh tokenだけを既存Mail鍵で暗号化保存し、短命access tokenは接続時に取得してDBへ保存しません。IMAP / SMTP用scopeは`https://mail.google.com/`のため、一般公開する場合はGoogleの審査要件を別途満たす必要があります。

Google CloudのUser typeがExternalかつPublishing statusがTestingの場合、Gmail scopeを含むrefresh tokenは原則7日で失効します。長期利用ではGoogle Cloud側の公開状態と審査要件を確認し、失効時はMail Account管理の「Gmail再接続」で再認可してください。

送信添付のApplication上限は最大5件、1件10 MiB、合計20 MiBです。ただしHosting側の`upload_max_filesize`、`post_max_size`、Web Server request-body limit、Mail provider側のmessage-size policyの方が小さい場合は、そちらが実質上限になります。受信メール／Sentメールでは添付ファイル一覧を表示し、1ファイルあたりdecoded content 25 MiBを上限としてダウンロードできます。IMAP接続は既存のOwner scope、Folder一致、public-address-only target validation、validated-IP pinningを維持します。

## X API Widget（上級者向け / Optional）

X Timeline Widgetは、X Developer Platformで発行したServer-side Bearer Tokenを使って、指定した公開Accountの最近の投稿をRead Onlyで取得します。X APIはPay Per Useのため、利用量とCredit残高はX Developer Console側でも確認してください。

| Key | Default | Runtime制約 / 補足 |
|---|---:|---|
| `APP_X_BEARER_TOKEN` | 空 | X Timelineを利用する場合だけ設定。Secretとして扱い、Git／配布ZIP／Browserへ出さない |
| `APP_X_CACHE_TTL_SECONDS` | `300` | 60〜3600秒。通常取得結果の短時間Cache |
| `APP_X_STALE_MAX_AGE_SECONDS` | `3600` | Cache TTL以上、最大86400秒。許可された一時障害時のstale上限 |
| `APP_X_TIMEOUT_MS` | `5000` | 1000〜10000ms。X API requestのTimeout |

`APP_X_BEARER_TOKEN`の状態は、追加Modalで次のように案内します。

| State | 意味 | 追加操作 |
|---|---|---|
| `missing` | Token未設定 | 無効 |
| `invalid_format` | 改行／制御文字等を含むLocal設定不正 | 無効 |
| `unverified` | Tokenは設定済みだが、現在のTokenでX API認証成功をまだ確認していない | 可 |
| `verified` | 現在のTokenで直近のX API認証成功を確認済み | 可 |
| `auth_failed` | 現在のTokenでHTTP 401を確認 | 可。ただしToken再発行／設定確認が必要 |

Modalを開くだけではX APIへ検証Requestを送りません。Pay Per Useの不要な消費を避けるため、実際のTimeline取得で得た認証結果だけをLocal connection stateへ反映します。状態保存にはTokenのSHA-256 fingerprintだけを使い、Raw TokenやfingerprintをBrowser API responseへ含めません。

`auth_failed`は、TokenをX Developer Console側で再発行したあとServer設定が古い場合などにも発生します。Server設定を更新するとfingerprintが変わるため、以前の確認状態は再利用せず`unverified`へ戻ります。

X Timelineは公開Accountの最近の投稿を対象とします。X本体の「おすすめ / For You」Feedは同じRecommendation結果を公式APIから取得出来ないため、このVersionの対象外です。

## Remote File Manager（V1.29 / Optional）

Remote File ManagerはFTP／明示FTPS／SFTP／HTTPS WebDAVのCredentialをServer側で暗号化して保持します。利用する場合は専用鍵とPrivate temporary directoryを設定してください。

| Key | Default | Runtime制約 / 補足 |
|---|---:|---|
| `APP_REMOTE_CREDENTIAL_KEY_ID` | `primary` | Credential envelopeのKey ID。Key rotationを行う場合の識別子 |
| `APP_REMOTE_CREDENTIAL_KEY_B64` | 空 | 必須。32-byte乱数をBase64化した値。DB/Git/Browserへ出さない |
| `APP_REMOTE_ALLOWED_PORTS` | `21,22,443` | Remote接続を許可するPortの明示Allowlist |
| `APP_REMOTE_PRIVATE_NETWORK_ENABLED` | `false` | LAN/NAS接続のServer側Master switch |
| `APP_REMOTE_PRIVATE_NETWORK_CIDRS` | 空 | Private network利用時のCIDR Allowlist。必要最小限にする |
| `APP_REMOTE_CONNECT_TIMEOUT_MS` | `5000` | 接続Timeout |
| `APP_REMOTE_TRANSFER_TIMEOUT_MS` | `60000` | Transfer Timeout |
| `APP_REMOTE_TRANSFER_MAX_BYTES` | `104857600` | Remote transferのApplication上限 |
| `APP_REMOTE_UPLOAD_MAX_REQUEST_BYTES` | `105906176` | Multipart requestのApplication上限 |
| `APP_REMOTE_TEMP_DIR` | `var/remote-tmp`相当 | `public/`外のPrivate writable directoryを推奨 |
| `APP_REMOTE_SSH_KNOWN_HOSTS_FILE` | 空 | SFTP利用時に必須。Trusted channelで検証したknown_hosts |
| `APP_REMOTE_USER_AGENT` | `iGuguru-RemoteFiles/1.29` | WebDAV等で使うUser-Agent |

Credential keyは次で生成します。

```bash
php -r "echo base64_encode(random_bytes(32)), PHP_EOL;"
```

適当な32/64文字を手入力する設定ではありません。Strict Base64 decode後が32 bytesちょうどである必要があります。Remote Connection登録後に鍵を変更・紛失すると、保存済みCredentialを復号できなくなります。

本番確認は `php tools/remote_file_env_check.php` を使います。Keyの実値は表示せず、cURL protocol、Sodium、SimpleXML、OpenSSL、SFTP option、Temporary directory等の準備状況を確認します。

Private/LAN接続は`APP_REMOTE_PRIVATE_NETWORK_ENABLED=true`だけでは許可せず、CIDR allowlistと個別Connection opt-inの両方が必要です。Loopback／link-local等はPrivate利用を有効にしても拒否します。

## `config/local.php` と環境変数

Shared hosting等で環境変数が使いにくい場合は `config/local.php` を使用します。ContainerやPHP-FPMでSecret管理を分離できる場合は環境変数を使用できます。

両方に同じKeyがある場合は環境変数が優先されます。想定外の古い環境変数が残っていると `local.php` の値が使われないため、切替時に確認してください。

## Backup対象

- `config/local.php`
- `APP_HASH_KEY`を保管するSecret store
- `APP_MAIL_CREDENTIAL_KEY_B64`を保管するSecret store（Mail利用時）
- `APP_MAIL_GOOGLE_OAUTH_CLIENT_SECRET`を保管するSecret store（Gmail OAuth2利用時）
- `APP_REMOTE_CREDENTIAL_KEY_B64`を保管するSecret store（Remote Files利用時）
- SFTPで使用する検証済みknown_hosts／private keyの保管場所
- Database接続情報
- Web server / PHP-FPM側の環境変数設定
- DocumentRoot、PHP Version、Extension、write permissionの記録

実値をRepositoryやDocumentationへ写さないでください。


## File Library quota（D5）

| Key | Default | 内容 |
|---|---:|---|
| `APP_FILE_QUOTA_MAX_BYTES` | `0` | Ownerごとの有効ファイルの合計バイト数。0は無効 |
| `APP_FILE_QUOTA_MAX_COUNT` | `0` | Ownerごとの有効ファイル件数。0は無効 |

非負整数のみ指定できます。不正な設定はFile Libraryへの新規保存を503で拒否します。既存利用者への突然の制限を避けるため初期値は0です。運用者は既存のOwner別使用量とHosting容量を確認して両方の上限を設定してください。通常UploadとRemote Filesからの取り込みに共通適用されます。上限超過時は409（file_quota_exceeded）で拒否し、既存ファイルは削除しません。削除済みの論理レコードは集計対象外です。MySQL/MariaDBのInnoDB Owner行ロックで同時保存を直列化します。全Writerが同じ設定・DBを使用することが前提です。

これは有効なFile Libraryメタデータの論理Quotaです。ディスク全体、孤立ファイル、PHP upload一時ファイル、Remote一時ファイル、DB外の書込みは含みません。Hosting側の容量・監視・孤立ファイル対応は別途必要です。


### D6-A GPT monthly local budget (development)

- `APP_OPENAI_USER_ID`: single allowed account, unset denies GPT; `OPENAI_API_KEY` is server-only; `APP_OPENAI_MODEL` defaults to gpt-6-luna.
- `APP_OPENAI_MONTHLY_LIMIT_USD`: optional installation-wide UTC calendar-month budget.
- `APP_OPENAI_OWNER_MONTHLY_LIMIT_USD`: optional owner-specific budget; both limits apply if configured.
- Unset/empty means no monetary limit; explicit "0" denies generation; example "5.00". Invalid nonempty values deny generation rather than silently disabling enforcement.
- Private state under var/security/openai-usage is required even when limits are disabled; preserve it with the existing usage state during update and restore. The monthly ledger begins with this implementation, not historical provider charges. Enable at a known billing boundary or leave room for earlier usage. UI credit baseline edits cannot reset monthly accounting.
- Local reservations use conservative estimates, not provider invoices or a guaranteed global billing ceiling. Image/PDF requests reserve the built-in model context maximum and may be denied even if actual usage would be smaller. Unknown models are allowed only with both limits disabled. Configure a provider-side hard spend limit independently; no new API key or Admin API permission is required here.
- Existing API timeouts and output limits remain. Only one provider call at a time across widgets/articles for the installation. A pending/unknown charge retains its reservation; settlement or operator reconciliation remains necessary. Do not delete the ledger to retry. Never enable automatic replay of an uncertain request.

## V1.59 鉄道の公式掲載情報（事業者別の任意有効化）

- `APP_TRAFFIC_JR_PUBLICATION_ENABLED`（既定 false）：JR西日本・広島地区の公式掲載JSON。
- `APP_TRAFFIC_HIRODEN_TRAM_PUBLICATION_ENABLED`（既定 false）：広島電鉄の電車運行案内HTML。

利用許諾と実環境からのPHP取得を確認するまでは false のままにします。有効化は private なサーバー設定のみ。利用者のWidget設定やHTTPパラメーターでは変更できません。事業者別に独立して有効化・停止可能です。設定の優先順位は既存の環境変数 > config/local.php > 既定値に従います。固定URL、TLS検証、公開IPのDNS pinning、本文2MiB上限、通信5秒、事業者・feed単位の共有ロックを利用します。外部通信は閲覧に伴う遅延取得方式であり、cronは不要です。運行情報は900秒間隔、JR路線マスターは86400秒間隔、失敗時は900秒以上の再試行制限（429/503のRetry-Afterを尊重）。手動更新でも制限を突破できません。

公式掲載情報は実際の現在の運行を保証しません。未掲載・取得失敗・古い情報を平常運行と断定しません。広電の正常化時HTMLとJRの一部状態名の実データ検証は別途必要です。停止時は公式リンクのみとなります。既存GTFS、アストラムラインには影響しません。キャッシュは `var/cache/traffic` の private な publication- 名前空間（診断用candidate-とは分離）に保存します。

### 利用許諾後の単発接続診断（定期取得はまだ無効）

サーバーのプロジェクトルートから以下のうち許諾済み事業者のみを1回実行します。

```sh
php tools/traffic_rail_preflight.php --authorized jr_west
php tools/traffic_rail_preflight.php --authorized hiroden_tram
```

設定を有効にする必要はありません。HTTPステータス、取得サイズ、取得日時、Last-Modified、正規化した路線別判定を出力します。生データ保存、DB操作、キャッシュ更新、設定変更は行いません。HTTP経由では実行できません。終了コード2は取得または解析の失敗、64は引数不正です。CLIのPHPとWebサーバーのPHP実行環境が異なる場合、Web側の通信・拡張モジュール確認も必要です。診断成功だけで運行状態や正常化の保証、許諾成立を意味しません。

### 許諾確認前に実施可能なオフライン事前診断

```sh
php tools/traffic_rail_preflight.php --check
```

外部通信を行わず、PHPバージョン、cURL・DOM・mbstring等の拡張、DNS関数・ファイルロック、共有キャッシュパスのシンボリックリンクと書き込み可能性、事業者別の有効設定を確認します。絶対パスや秘密情報を出力しません。DB・ファイルへの書き込みは行いません。終了コード0は検査項目が揃っていること、2は不足を示します。実際の通信・キャッシュ書き込み・Web SAPIでの実行可否は別の確認です。

9号線については公式運行系統一覧と電停ガイドの掲載範囲に差があるため、部分区間の自動判定は両方に共通する八丁堀～白島に限定します。全区間の告知は従来どおり市内線に反映します。
