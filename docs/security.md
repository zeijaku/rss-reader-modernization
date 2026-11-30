# Security Design

## Scope

この文書はSecure Baselineで導入したapplication-level security boundaryを説明します。Web server、OS、DB server、TLS certificate、hosting account等のinfrastructure securityを代替するものではありません。

## Public/private boundary

Web公開領域は `public/` のみとします。

```text
public/   Web公開
app/      private application code
config/   private configuration
var/      session/log/throttle/cache/migration runtime state
database/ sanitized schema/audit/migration/fake fixtures
```

`config/local.php`、real `.env`、DB dump、logs、sessions、backupはGitにもWeb公開領域にも置きません。

## Authentication

- Passwordは `password_hash(PASSWORD_DEFAULT)` で保存。
- Loginは `password_verify()`。
- successful login時に `password_needs_rehash()` を確認。
- Login identityはtrim/lowercaseしたemailをAPP_HASH_KEYでHMAC-SHA256化。
- Raw login emailをcredential identity columnへ保存しない設計。
- disabled userはlogin不可。
- duplicate active identityはambiguousとしてfail closed。
- Unknown Legacy password formatは推測・自動migrationしない。

### Password policy

Default minimum: 12。
Default maximum: 72 bytes。
値はprivate configから調整できます。

## Login throttling

Private file-backed stateを `var/security/login-throttle/` に保持します。

- identity + IP bucket
- IP bucket
- temporary block
- raw identity/IPをfilenameへ直接書かない
- `flock()` を使用

Hosting構成によっては複数Web node間でstate共有されません。Scale-outする場合はcentral storeへの移行が必要です。

## Session

- central Session bootstrap
- `var/session/` に保存
- strict mode
- cookie-only
- URL Session ID無効
- HttpOnly
- SameSite=Lax
- HTTPS時Secure
- browser-session cookie
- Login成功時ID rotation
- idle timeout
- absolute timeout
- LogoutでSession/Cookie破棄

Sessionにはuser ID、authenticated time、last activity、CSRF token等の最小情報だけを保持します。UI settingを長期Session cacheにしません。

## CSRF

Sessionにcryptographic tokenを持ち、次を保護します。

- Login
- Registration
- Logout
- API actions
- Feed fetch

APIではdispatcher境界でCSRFを検証します。

## Authorization / IDOR

Requestから送られたowner/user IDを信頼しません。

```text
Authenticated Session user_id
        ↓
resource owner
```

Content update/delete/fetchはresource IDだけでなくownerでscopeします。Settings/Tab/Stock targetもSession userへ固定します。

他user resourceへアクセスした場合はownership情報を不用意に明かさないnot-found behaviorを使用します。

## API contract

`public/api_v1.php` はHTTP boundary、`app/api.php` がdispatcherです。

- POST-only
- explicit action
- authenticated Session
- CSRF
- validation
- unified JSON error/success
- unexpected error detailsをpublicへ返さない

## SQL / database

- PDO exception mode
- native prepared statements
- parameter binding
- associative fetch
- MySQL `utf8mb4`
- user + user_conf creationはtransaction
- configurable table prefixはstrict identifier validation後だけ利用

Table identifiersはPDO parameterでbindできないため、prefixは英字/数字/underscoreに限定し、logical table名もallowlistから生成します。

## Input validation

主なvalidation:

- resource ID: positive integer
- content location: 0..3
- theme/style/navbar/icon: allowlist
- text: UTF-8 / control characters / length
- URL: protocol、userinfo、port、fragment等のpolicy

ValidationとHTML escapeは役割を分けています。

## SSRF / outbound HTTP

Feed fetchはserver-side requestを発生させるため、強い境界を設けています。

### URL / host

- HTTP / HTTPSのみ
- standard port 80 / 443
- userinfo拒否
- initial URLと全redirect targetを検証

### DNS / IP

A/AAAAを解決し、public destinationだけを許可します。

拒否対象には以下を含みます。

- loopback
- RFC1918 private
- link-local
- shared address
- documentation / TEST-NET
- benchmark
- multicast
- reserved
- IPv4-mapped special addresses
- IPv6 ULA / link-local / multicast / documentation等

DNS検証後はvalidated addressへconnectionをpinし、host nameはTLS SNI / certificate verification用に維持します。

### Redirect / TLS / limits

- cURL automatic redirect off
- manual redirect、各hopで再validation
- peer verification on
- hostname verification on
- connect timeout
- total timeout
- response size limit
- 2xx + non-empty responseのみ成功

## Server-side Feed cache

M1-EのCacheは `var/cache/feed/` に置き、`public/` 外かつGit管理外とします。Cache fileにはFeed本文、configured URL、redirect後のeffective URLが含まれるため、URL queryにtoken等がある場合もprivate runtime dataとして扱います。

- Cache / Lock filenameはconfigured URLのSHA-256で、raw URLを露出しない
- JSON + strict Base64 + body SHA-256
- PHP `serialize()` / `unserialize()`不使用
- successful safe Fetch + supported Feed Parse後だけ保存
- best-effort directory `0700`、file `0600`
- symlink targetを拒否
- Cache hitでも`FeedParser` / Item identity / XSS-safe API boundaryを通す
- ownership確認はCache lookupより前
- runtime Cache / Lock fileをrepository scanで除外

Cacheやfilesystemの失敗はSecurity boundaryを迂回せず、従来のSB-09 hardened Fetchへfallbackします。Cache自体を信頼して外部URLへ追加通信することはありません。

## XML

SimpleXML parsingでは `LIBXML_NONET` を使用し、XML parser自身がsecondary network fetch pathにならないようにします。

## XSS / output

- HTML text/attributeは `htmlspecialchars(ENT_QUOTES | ENT_SUBSTITUTE, UTF-8)`。
- Feed title/description等はtrusted HTMLとして扱わない。
- Feed item URLはvalidateしてからAPI payload/UIへ渡す。
- ClientはDOM APIでtextを設定。
- DB由来tab/navbar/stock等もescape/normalization。
- `_blank` linkは `noopener noreferrer`。

## Stock

Legacy版はStock登録時に記事ページをserver-side fetchしてtitleを抽出していました。Secure Baselineではこの追加outbound requestを廃止し、すでに取得・表示したFeed item title + validated URLを保存します。

## Error handling / logging

Productionは `APP_DEBUG=false`。HTTPでのDebug出力は `APP_ENV=development` または `testing` と `APP_DEBUG=true` の両方が必要です。Productionおよび未認識の環境名では、設定にかかわらずPHP Warning等をHTTP Responseへ出力しません。PHP起動前のHosting設定も別途確認してください。

- unexpected exceptionはgeneric response
- detailはprivate error logへ
- APIもgeneric JSON 500
- DB exception bodyをpublicへ出さない

Logsを有効にする場合もDocumentRoot外へ保存します。

## Database integrity decisions

- `utf8mb4_unicode_ci`
- relationship ID UNSIGNED
- query indexes
- `user_conf.user_id` UNIQUE
- Foreign KeyはBaselineでは追加しない

Foreign Keyを入れないのはSecurity omissionではなく、Legacy orphan/user deletion policyを自動決定しないための意図的な判断です。

## Repository / secret protection

`.gitignore` とSB-14 repository scanで次を除外します。

- local config
- real env
- DB dumps/backups
- Legacy archive
- logs
- sessions
- throttle state
- migration snapshots
- runtime Feed cache / lock files
- obvious private key/cloud key patterns

Version管理するSQLはreview済みschema/audit/migration/fake fixtureだけです。

## V1.13 Security review

### New entry points

V1.13で追加した `public/stock.php` と `public/settings.php` も、既存のSecurity boundaryを維持します。

- `stock.php` は中央Session bootstrapを使用し、未認証時はStock dataを取得せずLogin viewで終了。
- `settings.php` はSession userがない場合DashboardへRedirect。
- Mutationは引き続き `public/api_v1.php` のPOST / Session / CSRF / Validation boundaryを通す。
- Browserからowner/user IDをSecurity authorityとして受け取らず、Session userでscopeする。
- Stock/Settings分離のための新しいDB access pathや独自HTTP fetch pathは追加していない。

### CSP

現行CSPは `frame-ancestors 'self'`、`base-uri 'self'`、`form-action 'self'` を強制しています。Dashboardには既存のinline script/styleとLegacy frontend dependencyが残るため、V1.13では `default-src` / `script-src` / `style-src` 等を推測で追加しません。

より厳格なCSPは、inline依存を棚卸しし、nonce/hashまたは外部file化を進めた後に段階導入します。Security headerを増やすこと自体より、既存画面を壊さず検証可能なPolicyにすることを優先します。

### HTTPS / HSTS

ApplicationはHTTPS request時にSession cookieへ `Secure` を付与します。HSTSはBrowserへ長期間残るhost-level policyのため、Repositoryから本番HTTPS強制状態を確認できない現段階では自動追加しません。

Productionでは次をHosting / Web server側で確認します。

- HTTPからHTTPSへ確実にRedirectされる。
- 全運用URLがHTTPSで利用できる。
- 証明書更新が継続できる。
- 上記を確認した後にだけHSTS導入を判断する。

### Runtime configuration check

`php tools/healthcheck.php` は秘密値そのものを表示せず、Productionで重要なRuntime stateを確認します。

- `APP_ENV` / `APP_DEBUG`
- `APP_HASH_KEY` が設定済みか、32文字以上か
- Session / Feed cache / Login throttleの保存先と書込み可否
- 各Runtime storageが `public/` 外か
- `config/local.php` の有無と `public/` 外配置
- Registration設定

`APP_HASH_KEY`、DB password、Mail credential等の実値はHealthcheckへ出力しません。

## V1.19 Security boundary update

### Deployment boundary

最も単純で安全な構成は、従来どおりWeb ServerのDocumentRootを`public/`へ向ける構成です。この場合、`app/`、`config/`、`var/`、`database/`、`tests/`、`tools/`、`docs/`はURL空間へ直接出しません。

既存のRental Server互換としてApplication RootがWebから見える構成も維持しています。この構成ではRoot `.htaccess` がPrivate pathを拒否し、実在する公開Assetだけを`public/`へ内部Rewriteします。この互換防御はApache / `.htaccess` / `mod_rewrite`が有効であることが前提です。Nginx等へ移す場合はRuleを自動継承しないため、同等の拒否RuleをServer設定へ移してください。

`public/.htaccess`では、直接実行可能なPHPをホワイトリストで明示的に限定します。V1.47.0の現行ソースは **23 Endpoint** で、File Library、Remote Files、Calendarなどの後継Endpointも含みます。最新一覧は[`docs/v1-19-public-endpoints.md`](v1-19-public-endpoints.md)を参照してください。現行PHPファイルと許可リストの一致は回帰テストで検証しています。

新しいPHP Endpointを追加する場合は、実装Fileを置くだけでは公開されません。Method、Anonymous可否、Authentication、CSRF、Authorization、DB / External accessを確認してPublic Endpoint MatrixとWhitelistを同時に更新します。

### API request size

`public/api_v1.php`は`APP_API_MAX_REQUEST_BYTES`（Default 1 MiB）をApplication-level guardとして使用します。AuthenticationとCSRFを先に確認するため、未認証RequestやInvalid CSRFへSize情報を優先して返しません。

PHPは通常のPOST bodyをApplication code実行前にParseするため、このGuardだけでRequest-body DoSを完全には防げません。ProductionではHosting / PHPの`post_max_size`とWeb Server側上限も別途確認します。

### Registration abuse

Registrationが有効な環境では、IP単位のfile-backed throttleを`var/security/login-throttle/`配下で使用します。Defaultは15分Window、IPあたり10試行、到達後15分Blockです。Raw IP、Email、Password、Honeypot値をThrottle stateへ保存しません。

限定利用で新規登録が不要な環境は、`REGISTRATION_ENABLED=false`を運用設定として選択できます。Repository側Defaultは既存互換のため`true`のままです。

### Browser security headers

CSPは段階導入を維持し、現在は次を強制します。

- `frame-ancestors 'self'`
- `base-uri 'self'`
- `form-action 'self'`
- `object-src 'none'`

`script-src` / `style-src` / `connect-src`の全面制限は、既存Inline Style、動的Style、外部Video/HLS、各Widget通信のブラウザ実測なしには追加しません。hls.js自体の実行ファイルはV1.46以降ローカル同梱ですが、配信メディアは外部ドメインになり得ます。HSTSも完全HTTPS運用をHosting側で確認してから導入します。

### HTTPS detection / proxy

Session / Remember Me cookieの`Secure`判定はApplicationが直接認識するHTTPS状態を基準にします。Reverse Proxy配下だからという理由だけで、任意の`X-Forwarded-Proto`を信頼する変更は行いません。TLS termination構成を採用する場合は、信頼するProxy範囲とHeader上書き保証をServer側で確定してからApplication側対応を検討します。

Public Endpoint一覧は[`v1-19-public-endpoints.md`](v1-19-public-endpoints.md)、今後の追加機能Reviewは[`v1-19-security-checklist.md`](v1-19-security-checklist.md)を参照してください。

## V1.47-B P1: FTP deployment policy and error-log minimization

- 既存のRemote Files画面には平文FTPの暗号化欠如警告があります。この警告は継続します。
- `APP_REMOTE_PLAINTEXT_FTP_ENABLED` はデフォルト `true`（従来互換）。本番の `config/local.php` または環境変数で `false` を指定すると、平文FTPの接続新規作成・更新・保存済み接続の利用を拒否します。
- 保存済み接続は削除しません。再び `true` に戻せば利用可能ですが、機密通信にはSFTP/FTPSを推奨します。
- 対象は `ftp` のみ。暗号化された `ftps`、`sftp`、HTTPS WebDAVには適用されません。
- 公開API境界と起動時の未捕捉例外ログは、メッセージ本文・ファイルパス・行番号を記録せず、追跡用referenceと例外クラス（APIはaction/user IDも）を記録します。個別モジュールが出力するログについては別途点検が必要です。
- P0のAPI制限（デフォルト全体600回/分、network分類120回/分）は互換性優先の**暫定値**です。合理的な本番閾値には実測データが必要です。

## Production checklist

- HTTPSを使用。
- `APP_DEBUG=false`。
- `APP_HASH_KEY` を32文字以上の十分にランダムなsecretにする。
- `APP_HASH_KEY` は既存ユーザーのログインIdentity生成に使用するため、運用開始後は安易に変更しない。
- `APP_HASH_KEY` を紛失すると既存メールアドレスから同じIdentityを再生成できないため、安全な場所へバックアップする。
- `config/local.php` をprivateに保持。
- DB accountへ必要最小限の権限を付与。
- `REGISTRATION_ENABLED` を運用方針に合わせる。
- Session/throttle/cache directoriesのwrite permissionを確認。
- PHP / MySQL / dependenciesのsecurity updateを継続する。
- Backup/restore手順を別途保持する。

## Known limitations

- File-based login throttlingはsingle/shared filesystem前提。
- Application layerだけではreverse proxy/CDN/hosting network policyを保証できない。
- Foreign Key未導入。
- Legacy frontend dependenciesは後段で刷新予定。
- Feed cacheはsingle/shared filesystem前提。複数Web nodeでは共有storageまたは別cache backendが必要。
- ETag / Last-Modified / HTTP 304とbounded stale-if-errorを実装済み。Security errorはstale表示やBackoffで隠さない。

SecurityはSB-15で完了ではなく、今後のEngine/Frontend変更でも回帰testを維持する前提です。

### D5 password registration/change policy

New passwords must satisfy the configured minimum Unicode code-point count and bcrypt's 72-byte ceiling on the supported PHP matrix. The local common-password digest corpus is checked only for new credentials; existing logins are not blocked by this corpus. No password or digest is sent to a remote service. See `app/data/common-passwords-NOTICE.txt` for the snapshot, policy coverage, licensing, and limitations. Missing or invalid corpus data fails closed for registration/change.

### D5 concurrent authentication admission

Before password/second-factor verification, reserve an attempt atomically in the existing private file-backed storage. Separate admission IP and identity+IP buckets use the existing LOGIN_RATE_* / AUTH_2FA_RATE_* thresholds and window/block durations; existing failure counters remain. All admitted attempts (including successful ones) consume the IP admission budget until expiry; success clears pair state only, under the lock instead of unlinking. For default thresholds this is at most 30 attempts per IP per 15 minutes per password/second-factor family. Account settings/step-up share the password family. An IP rejection happens before allocating new identity buckets. No account-wide lockout; shared NAT/proxy addresses may need operator review, and distributed-IP attacks remain a deployment concern. Corrupt/oversized state, symlinks and write errors fail closed. Do not delete live counter files concurrently with requests; stop traffic first for maintenance. Single/shared filesystem scope only. No proxy header is trusted, no credentials are persisted.

### D5 Security Activity ownership

Failed credential login events resolve a unique active account subject at write time using the keyed identity. A failed login is not proof of an authenticated actor. Owner UI reads only rows bound to its user ID; historical NULL-user rows and unknown/ambiguous subjects remain private audit evidence and are not reassigned or deleted. Reuse of an email address cannot expose another account's historical events. No schema migration or data backfill. Audit writes remain best effort and never log credential contents.

### D5 Recovery Code generation policy

New Recovery Codes contain 24 independently generated base32 characters (120 bits), displayed as six groups of four. Existing 16-character/80-bit v1 codes retain their exact hash and one-time semantics; no database migration, secret rotation, or forced replacement. New v2 SHA-256 hashes are domain-separated from v1 and bound to user ID. Recommend voluntary regeneration while the Authenticator is available, since legacy codes do not satisfy the >=112-bit criterion for a plain hash. Regeneration explicitly invalidates all prior codes as before. Rollback to pre-D5 application code cannot consume newly issued v2 codes: preserve access to Authenticator and prefer forward fix; do not restore stale security records or replay used codes. Login and Step-up accept both lengths. New issue/display validates six groups. Existing 32-character input bound accommodates the 29-character formatted code.

### D5 sensitive account changes

Email/password update APIs check current MFA state on the server before reserving a password attempt or entering the existing mutation service. Enrolled accounts must have an active owner-matched recent MFA Step-up grant; current-password verification is still mandatory within the mutation. Non-enrolled accounts retain the existing current-password flow. Unavailable/malformed MFA policy returns generic 503, not a bypass. A successful update rotates the session/CSRF and clears the grant as before. Dashboard and Settings guide users to the existing Security tab and reset stale Step-up UI when the API rejects. No forced MFA enrollment or new settings/migration. Concurrent factor-state changes across sessions and all other MFA management/session-revocation operations still need separate review.

### D5 session revocation reauthentication

Individual/all-other Session revocation now requires the current password for every request (one fresh factor). The existing password attempt admission and failure buckets are reused; invalid/missing password cannot revoke a Session, a valid password cannot override owner scoping, and strict positive Session IDs reject malformed inputs. Password is cleared from the input before the request and on Account Settings close; never recorded in audit telemetry. Normal logout of the current Session is unchanged. No schema/config change.

### D5 TOTP enrollment concurrency

Confirmation and enabled-code consumption now compare the exact verified encrypted Secret envelope in the conditional UPDATE, in addition to owner, enabled state and replay step. If a concurrent change or re-encryption occurs, the proof fails closed and the user retries. Recovery generation binds the verified enrollment snapshot to its replacement transaction; the transaction locks the same TOTP row as disable, rechecks enabled state and envelope hash, and refuses stale issuance before deleting or inserting recovery rows. No key/secret format, TOTP clock-skew window, schema or prior enrollment changes. Synthetic fixtures inject changes between SELECT and UPDATE; full simultaneous production workload not exercised.


## D5: 運用ログと保持方針の確認

以下はApplication sourceで確認したLog sinkの一覧です。Hostingで実際に設定されたPathや転送先・権限を確認した結果ではありません。

| Sink | 保存先・形式 | 保持・アクセス上の確認事項 |
|---|---|---|
| Communication telemetry | `var/log/communication/requests-0.log` ～ `requests-6.log`、UTC JSONL | Opt-in。最大7ファイル、各最大10 MiB、1～7日のローテーション（書込み時）。0700/0600とbounded lock。無通信期間中の定期削除を保証しない |
| Legacy access log | `APP_LOG_PATH`、既定 `var/log/access.log`、JST offset付きテキスト | Opt-in。Application内のローテーションなし。Hosting側で容量・保持・権限を設定 |
| PHP/application error | `APP_ERROR_LOG_PATH`、既定 `var/log/error.log`、PHP log形式 | 設定先が書込み可能な場合に適用。PHP/Hosting側のfallbackやstartup log、時刻、ローテーションも確認 |
| Authentication audit | Prefix付き `auth_audit_log` DB table、固定イベント・結果・認証方式等 | Owner別UI表示は最新20件まで（DB保持件数の制限ではない）。DB上のtimestampはtimezone offsetなし。自動削除・改ざん防止・監査書込み失敗の本番監視は未確立 |
| Mail/provider diagnostic | PHP/application error sink | 固定分類や例外classを使う観測済み経路。全providerの間接的なログ情報の安全性は未確認 |
| Web server / reverse proxy / DB / OS | Hosting依存 | Path、形式、外部転送先、権限、保持期間、時計の同期を運用者が確認 |

Productionに適用する前に、(1) 保存先がWeb公開範囲外か、(2) 実行userと管理user以外が読めないか、(3) Request body、Cookie、認証Header、秘密URLやcredentialがHostingのaccess/error logに含まれないか、(4) 容量・保持期間とバックアップの扱い、(5) UTC/JST等の解釈と時計同期、(6) 監査書込み失敗や容量不足の通知経路、(7) 独立保護されたログ保存先が必要か、を確認します。

認証監査DBの削除期間やLegacy/PHPログの自動削除は今回設定しません。証跡の消失を避けるため、保管目的・容量・運用者の承認に基づいて別途実施してください。File Libraryの論理Quotaと物理ディスクの監視は別の対策です。


### D5: Context-specific password policy

New registration/password change rejects the existing common-password corpus and exact normalized weak product/role words: `iguguru`, `rssreader`, `rssreadermodernization`, `igugururssreader`, `rssreaderiguguru`, `admin`, `administrator`, `root`, `password`. The comparison ignores ASCII case, digits and the separators listed in auth_context_password_is_blocked(); it does not reject arbitrary passphrases containing these words. The actual password is never normalized for hashing. Existing passwords and login are unchanged; no periodic expiry or forced password change is introduced. This is a product-specific list, not a comprehensive organization- or breach-specific dictionary.

The HTML File Library upload/delete form uses the same authenticated owner request budget as the JSON upload and other direct routes, after CSRF and action validation. Quota and rate failures use the existing localized notice area; no change to successful upload/delete navigation.


### D5: Authentication audit failure visibility

Audit writes remain best-effort: unavailable audit storage never blocks otherwise valid authentication or changes. A fixed `Authentication audit write failed.` diagnostic now reaches the configured PHP error log even with APP_DEBUG=false, at most once per request; no exception text, identity, event or credential is logged. This is not a global rate cap or delivery guarantee. Configure host rotation and monitoring for this message; verify alert delivery and access in the actual deployment. If audit storage is unavailable, restore the table/permissions rather than disabling authentication safeguards. Audit history is not automatically deleted. The storage time basis is the PHP runtime timezone (legacy DATETIME without offset); approve retention and confirm historic timezone before any purge. No new automatic destructive process.
