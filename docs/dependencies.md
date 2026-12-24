# Runtime dependencies and licenses

この文書は、現在のApplicationが使用する主要なFrontend / Backend dependencyとLicense boundaryを整理したInventoryです。Versionごとの導入履歴ではなく、Current Runtimeを基準にします。

Repository全体のThird-Party Noticeは [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) を正本として参照してください。

## Current dependency inventory

| Component | Version | Runtime path / loading | License |
|---|---:|---|---|
| Bootstrap | 5.3.8 | `public/css/bootstrap-5.3.8.min.css`, `public/js/bootstrap.bundle-5.3.8.min.js` | MIT |
| Bootswatch | 5.3.8 | 7 Theme CSS | MIT |
| jQuery | 3.7.1 full build | `public/js/jquery-3.7.1.min.js` | MIT |
| Popper | 2.11.8 (Bootstrap 5.3.8 upstream lock) | standalone runtime fileなし | MIT |
| Font Awesome Free | 6.7.2 | `public/css/all.css`, TTF / WOFF2 | CC BY 4.0 / SIL OFL 1.1 / MIT |
| hls.js | 1.7.3 | `public/js/hls-1.7.3.min.js` をHLS Widget使用時だけlazy load | Apache-2.0 |
| PHPMailer | 7.1.1 | `app/mail/vendor/phpmailer/phpmailer/` | LGPL-2.1-only |

## Frontend

通常Bootstrapを含め、画面から選択できるThemeは8種類です。

```text
Normal
Yeti
Minty
Flatly
Journal
Sketchy
Solar
Slate
```

Bootswatchとして同梱するのはNormalを除く7 Themeで、Bootstrapと同じ5.3.8へ揃えています。

jQueryはAJAXを含む3.7.1 full buildを使用します。

Popperのstandalone runtime fileは使用せず、必要なBootstrap Componentは`bootstrap.bundle-5.3.8.min.js`内の実装を使用します。

HLS WidgetはBrowser Native HLSをFallbackとして維持し、MSE対応Browserでは必要な場合だけRepository同梱のhls.js 1.7.3を`APP_ASSET_REVISION`付きでlazy loadします。外部CDNから実行JavaScriptを取得しません。配布artifactのSHA-256は`docs/hls.js-1.7.3-sha256.txt`で固定します。

## Backend mail dependency

SMTP送信にはPHPMailer 7.1.1の限定SourceをRepositoryへ同梱します。

ProductionでComposer実行を必須にせず、Runtime PackageだけでMail送信に必要なSourceを持つ方針です。

Gmail OAuth2はApplication側のMail機能として実装済みで、Password方式Mail Accountと併存します。PHPMailerの存在をOAuth2の未実装・実装判定には使用しません。

### Composer IMAP Runtime

ImapEngine 1.25.12 と推移依存関係は `tools/mail-runtime/composer.json` / `composer.lock` で固定します。D5 の CI で実際に解決・監査済みの 38 package を採用し、PHP platform 8.3.0 を維持します。Runtime build は lock をコピーし、`composer install --no-dev --no-scripts --no-plugins`、`composer audit --locked`、実行環境の platform 検査を実施します。解決結果を勝手に更新しません。更新時は意図的に lock を再生成し、差分・ライセンス・advisory・回帰を確認します。

Composer package/license の正本は lock 内の `packages` と各 vendor 同梱 License です（MIT / BSD-2-Clause）。Composer audit は vendored frontend / PHPMailer の監査を代替しません。別途 `tools/audit_vendored_dependencies.py` が上記の配布対象の正確な package/version を GitHub Global Security Advisories API（reviewed, non-withdrawn）で照合します。Popper は Bootstrap v5.3.8 upstream package-lock.json の 2.11.8 を根拠にしています。通信失敗や該当 advisory があれば CI を失敗させ、手動 review を要求します。該当なしは既知 advisory の範囲での結果であり、全脆弱性の不存在を意味しません。

## Removed legacy runtime dependencies

次はHistorical file / license evidenceを除き、Current Runtime dependencyとして扱いません。

- Bootstrap 4.1.3のlegacy CSS / JavaScript / Source Map
- Bootswatch 4.1.3 Theme CSS
- jquery-drawer 3.2.2
- iScroll 5.2.0-snapshot
- standalone Popper JavaScript

右DrawerはBootstrap Offcanvasを使用します。

## License boundary

- Root [`../LICENSE`](../LICENSE) はProject独自CodeとModernizationで追加・変更した部分のMIT License
- Vendored / Runtime-loaded third-party componentはRoot Licenseで再Licenseしない
- 配布CSS / JavaScript内の上流License headerは削除しない
- Font AwesomeのIcon / Font / Codeには各上流Licenseが適用される
- Brand iconは各権利者の商標であり、同梱だけで推奨・提携を示すものではない
- PHPMailerは同梱する上流`LICENSE`を維持する
- hls.jsはApache-2.0 noticeを維持する

正確なVersion、Path、License copyは [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) を参照してください。


## D5 dependency maintenance policy

Review advisories on every CI Runtime build and review dependency updates at least monthly. Target remediation from discovery: critical (including known exploitation) triage within 24 hours and patch or mitigate within 7 days; high within 14 days; medium within 30 days; low within 90 days. If an applicable fix is unavailable, record affected version, exposure, compensating control, owner, review date and rationale; do not silently waive the finding. Ordinary supported dependency updates are reviewed quarterly and tested before changing the pinned lock or vendored assets. These are engineering review targets, not proof of historical compliance or automatic production changes.

## D5 Runtime SBOM

The deterministic Runtime builder writes `RUNTIME_SBOM.json` inside the archive and covers it in `RELEASE_MANIFEST.sha256`. It lists the seven vendored dependencies (including bundled Popper), the actual Composer production packages, and three external datasets (SCOWL, JMdict, common-password digest corpus) with source, version, license notice paths and SHA-256 for packaged component files. The verifier regenerates the inventory from the actual ZIP, checks the installed Composer metadata against the lock, and requires license files. It is a project-specific JSON inventory, not a claim of SPDX/CycloneDX schema conformance. OS/PHP extensions, browsers, remote Google Fonts, external providers and build-only tools are outside this shipped-component inventory; their environment and provider review remain separate.

ImapEngine's upstream .gitattributes marks license.md export-ignore; the Composer dist archive omits it. Retain the exact MIT notice from pinned source reference e052d71dfb463a0aa1b956eb165d17a49ee423e8 as `licenses/composer/imapengine-1.25.12-MIT.txt`. The Runtime SBOM requires it; any future version needs a fresh license review.

The exact vendored advisory check may use the ephemeral CI job token with existing contents:read permissions to avoid unauthenticated shared-IP rate limits. It is scoped to the audit step, only sent to the fixed api.github.com advisory endpoint over HTTPS, and redirects are rejected. Never log or package the token. Local invocation can remain unauthenticated. HTTP errors, invalid response, pagination or advisory findings still fail the gate; no stale/unauthenticated fallback after a failed request.
