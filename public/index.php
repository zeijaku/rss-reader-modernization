<?php

declare(strict_types=1);

header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');

require_once dirname(__DIR__) . '/app/bootstrap.php';
require_once dirname(__DIR__) . '/app/common/common_login.php';

app_session_start();
app_send_private_no_store_headers();
access_log();

$token = isset($_POST['token']) && is_string($_POST['token']) ? $_POST['token'] : null;
$resultAuth = ['ok' => false];
$twoFactorResult = ['ok' => false];
$authCsrfInvalid = false;
$authTrapFilled = false;

if ($token === 'login' || $token === 'regist') {
    $trapValue = $_POST[AUTH_FORM_TRAP_FIELD] ?? null;
    $authTrapFilled = auth_form_trap_is_filled($trapValue);
}

if (in_array($token, ['login', 'regist', '2fa', '2fa_recovery', '2fa_cancel'], true)) {
    $submittedCsrf = isset($_POST['csrf_token']) && is_string($_POST['csrf_token']) ? $_POST['csrf_token'] : null;
    if (!app_csrf_is_valid($submittedCsrf)) {
        $authCsrfInvalid = true;
        http_response_code(403);
    }
}

if ($token === 'login' && !$authCsrfInvalid) {
    $email = isset($_POST['email']) && is_string($_POST['email']) ? $_POST['email'] : '';
    $password = isset($_POST['password']) && is_string($_POST['password']) ? $_POST['password'] : '';
    $rememberRequested = persistent_login_is_requested($_POST['remember_me'] ?? null);
    $ipAddress = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $throttleIdentity = auth_throttle_identity($email);
    $throttle = login_throttle_status($throttleIdentity, $ipAddress, null, true);

    if (!$throttle['blocked']) {
        if ($authTrapFilled) {
            auth_dummy_password_verify($password);
            $resultAuth = ['ok' => false, 'reason' => 'invalid_credentials'];
        } else {
            $resultAuth = auth_authenticate($email, $password);
        }
        if (($resultAuth['ok'] ?? false) === true) {
            $authenticatedUserId = (int) $resultAuth['user_id'];
            try {
                $totpStatus = auth_totp_status($authenticatedUserId);
                $twoFactorEnabled = ($totpStatus['enabled'] ?? false) === true;
            } catch (Throwable $exception) {
                error_log('TOTP status check failed during login: ' . $exception::class);
                $resultAuth = ['ok' => false, 'reason' => 'authentication_unavailable'];
                $twoFactorEnabled = false;
            }

            if (($resultAuth['ok'] ?? false) === true) {
                login_throttle_record_success($throttleIdentity, $ipAddress);
                if ($twoFactorEnabled) {
                    // Never leave an older persistent credential active while a new password login waits for TOTP.
                    persistent_login_revoke_current();
                    app_session_begin_pending_auth($authenticatedUserId, 'password', $rememberRequested);
                    header('Location: ./?auth=2fa', true, 303);
                    exit;
                }

                app_session_login($authenticatedUserId);
                auth_audit_log_record(
                    'login',
                    'success',
                    $authenticatedUserId,
                    auth_audit_log_identity_hash($email),
                    'password'
                );
                if ($rememberRequested) {
                    persistent_login_issue_for_user($authenticatedUserId);
                } else {
                    persistent_login_revoke_current();
                }
                header('Location: ./', true, 303);
                exit;
            }
        }
        if (($resultAuth['reason'] ?? '') !== 'authentication_unavailable') {
            auth_audit_log_record(
                'login',
                'failure',
                null,
                auth_audit_log_identity_hash($email),
                'password'
            );
            login_throttle_record_failure($throttleIdentity, $ipAddress);
        }
    } else {
        $resultAuth = ['ok' => false, 'reason' => 'throttled'];
    }
} elseif (($token === '2fa' || $token === '2fa_recovery') && !$authCsrfInvalid) {
    $pendingUserId = app_session_pending_user_id();
    if ($pendingUserId === null || app_session_pending_is_expired()) {
        app_session_cancel_pending_auth();
        app_flash_set('auth_notice', '2段階認証の有効期限が切れました。もう一度ログインしてください。', 'warning');
        header('Location: ./', true, 303);
        exit;
    }

    $ipAddress = substr((string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), 0, 128);
    $factorThrottle = auth_2fa_throttle_status($pendingUserId, $ipAddress, null, true);
    if (!$factorThrottle['blocked']) {
        try {
            if ($token === '2fa_recovery') {
                $submittedRecoveryCode = isset($_POST['recovery_code']) && is_string($_POST['recovery_code'])
                    ? trim($_POST['recovery_code'])
                    : '';
                if (strlen($submittedRecoveryCode) > 32) {
                    $submittedRecoveryCode = '';
                }
                $verified = auth_recovery_code_consume($pendingUserId, $submittedRecoveryCode);
            } else {
                $code = isset($_POST['totp_code']) && is_string($_POST['totp_code'])
                    ? trim($_POST['totp_code'])
                    : '';
                if (strlen($code) > 16) {
                    $code = '';
                }
                $verified = auth_totp_verify_enabled_code($pendingUserId, $code);
            }

            if ($verified) {
                auth_2fa_throttle_record_success($pendingUserId, $ipAddress);
                $pendingSource = app_session_pending_source();
                $rememberRequested = app_session_pending_remember_requested();
                $rememberSelector = app_session_pending_remember_selector();
                $completedUserId = app_session_complete_pending_auth();
                if ($completedUserId === null) {
                    throw new RuntimeException('Pending authentication state changed before completion.');
                }

                if ($pendingSource === 'password') {
                    if ($rememberRequested) {
                        persistent_login_issue_for_user($completedUserId, true);
                    } else {
                        persistent_login_revoke_current();
                    }
                }
                if ($pendingSource === 'remember' && $rememberSelector !== null) {
                    if (!remember_token_mark_second_factor_verified($completedUserId, $rememberSelector)) {
                        // Login is valid, but do not pretend this browser gained
                        // a new trust window when the exact token was not updated.
                        error_log('Remember Token second-factor trust update did not affect one row.');
                    }
                }

                $factorMethod = $token === '2fa_recovery' ? 'recovery' : 'totp';
                auth_audit_log_record('two_factor', 'success', $completedUserId, null, $factorMethod);
                if ($factorMethod === 'recovery') {
                    auth_audit_log_record('recovery_code', 'success', $completedUserId, null, 'recovery');
                }
                $loginMethod = ($pendingSource === 'remember' ? 'remember' : 'password') . '+' . $factorMethod;
                auth_audit_log_record('login', 'success', $completedUserId, null, $loginMethod);

                // Remember restoration already rotated/set its persistent token before this challenge.
                header('Location: ./', true, 303);
                exit;
            }
            auth_2fa_throttle_record_failure($pendingUserId, $ipAddress);
            auth_audit_log_record(
                'two_factor',
                'failure',
                $pendingUserId,
                null,
                $token === '2fa_recovery' ? 'recovery' : 'totp'
            );
            $twoFactorResult = ['ok' => false, 'reason' => 'invalid_code'];
        } catch (Throwable $exception) {
            error_log('Second-factor login verification failed: ' . $exception::class);
            $twoFactorResult = ['ok' => false, 'reason' => 'authentication_unavailable'];
        }
    } else {
        $twoFactorResult = ['ok' => false, 'reason' => 'throttled'];
    }
} elseif ($token === '2fa_cancel' && !$authCsrfInvalid) {
    persistent_login_revoke_current();
    app_session_cancel_pending_auth();
    header('Location: ./', true, 303);
    exit;
} elseif ($token === 'regist' && !$authCsrfInvalid) {
    $email = isset($_POST['email']) && is_string($_POST['email']) ? $_POST['email'] : '';
    $password = isset($_POST['password']) && is_string($_POST['password']) ? $_POST['password'] : '';
    $ipAddress = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $registrationThrottle = REGISTRATION_ENABLED
        ? registration_throttle_consume($ipAddress)
        : ['allowed' => true, 'retry_after' => 0];

    if (!$registrationThrottle['allowed']) {
        // Keep the existing generic registration failure response. Do not
        // disclose whether an IP bucket is currently throttled.
        $registration = ['ok' => false, 'reason' => 'registration_failed'];
    } else {
        $registration = $authTrapFilled
            ? ['ok' => false, 'reason' => 'registration_failed']
            : auth_register($email, $password);
    }

    if (($registration['ok'] ?? false) === true) {
        header('Location: ./?result=regist', true, 303);
        exit;
    }

    $reason = (string) ($registration['reason'] ?? 'registration_failed');
    if ($reason === 'registration_disabled') {
        header('Location: ./?result=regist_disabled', true, 303);
    } elseif ($reason === 'invalid_password') {
        header('Location: ./?result=regist_password', true, 303);
    } else {
        header('Location: ./?result=regist_error', true, 303);
    }
    exit;
}

$currentUserId = app_session_user_id();
$ui = $currentUserId !== null ? user_ui_config($currentUserId) : app_safe_ui_config(default_ui_config());
$tabParam = app_tab_from_query($_GET['tab'] ?? null);
$showVoiceAssistant = $currentUserId !== null && is_int($tabParam) && $tabParam >= 0 && $tabParam <= 3;
$showOpenaiWidget = $currentUserId !== null && is_int($tabParam) && openai_widget_allowed_user($currentUserId);
if ($showVoiceAssistant) {
    header('Permissions-Policy: camera=(), microphone=(self), geolocation=(), payment=()');
}

if ($tabParam === 'stock') {
    $stockRedirectParams = [];

    $validatedStockQuery = app_validate_text($_GET['q'] ?? '', 128, true);
    if ($validatedStockQuery !== null && trim($validatedStockQuery) !== '') {
        $stockRedirectParams['q'] = trim($validatedStockQuery);
    }

    $validatedStockSort = app_validate_enum($_GET['sort'] ?? 'newest', ['newest', 'oldest', 'title']);
    if ($validatedStockSort !== null && $validatedStockSort !== 'newest') {
        $stockRedirectParams['sort'] = $validatedStockSort;
    }

    $validatedStockPage = app_validate_positive_int($_GET['page'] ?? '1');
    if ($validatedStockPage !== null && $validatedStockPage > 1) {
        $stockRedirectParams['page'] = $validatedStockPage;
    }

    $validatedStockTag = app_validate_positive_int($_GET['tag'] ?? null);
    if ($validatedStockTag !== null) {
        $stockRedirectParams['tag'] = $validatedStockTag;
    }

    $stockRedirectQuery = http_build_query($stockRedirectParams, '', '&', PHP_QUERY_RFC3986);
    $stockRedirectUrl = './stock' . ($stockRedirectQuery !== '' ? '?' . $stockRedirectQuery : '');
    header('Location: ' . $stockRedirectUrl, true, 302);
    exit;
}
?>

<!doctype html>
<html lang="ja">
<head>
    <meta charset="utf-8">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, shrink-to-fit=no">

    <meta name="robots" content="index,follow">
    <meta name="description" content="iGuguruはRSSを登録して好きな形に編集し一覧表示させることが出来るサービスです">
    <meta name="keywords" content="iGuguru beta,igoogle,rss,bootstrap,jquery">

    <title>iGuguru</title>
    <link rel="icon" type="image/png" href="<?php echo htmlspecialchars(app_asset_url('favicon.png'), ENT_QUOTES, 'UTF-8'); ?>">
    <meta name="csrf-token" content="<?php echo htmlspecialchars(app_csrf_token(), ENT_QUOTES, 'UTF-8'); ?>">
    <?php echo app_capability_meta($currentUserId); ?>
    <!-- Bootstrap -->
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/' . resolve_theme_stylesheet($ui['conf_style'] ?? null)), ENT_QUOTES, 'UTF-8'); ?>">
    <!-- Fontawesome -->
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/all.css'), ENT_QUOTES, 'UTF-8'); ?>">
        <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/dashboard.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/notification-center.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/utility-widgets.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/mini-game.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/game-widget.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/cursor-field.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/game-2048.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/reversi.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/clock-timer.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/memo-widget.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <?php if ($showVoiceAssistant): ?>
    <link rel="stylesheet" href="<?php echo app_html(app_asset_url('css/voice-assistant.css')); ?>">
    <?php endif; ?>
    <?php if ($showOpenaiWidget): ?>
    <link rel="stylesheet" href="<?php echo app_html(app_asset_url('css/openai-widget.css')); ?>">
    <?php endif; ?>
    <?php if ($currentUserId === null): ?>
    <link rel="stylesheet" href="<?php echo htmlspecialchars(app_asset_url('css/auth.css'), ENT_QUOTES, 'UTF-8'); ?>">
    <?php endif; ?>

</head>
<body<?php echo $currentUserId === null ? ' class="auth-page"' : ''; ?>>
<a class="skip-link" href="#main-content">本文へ移動</a>

<?php
/* ログインしていれば login画面 表示 */
if ($currentUserId === null) {
    if (app_session_has_pending_auth()) {
        $twoFactorMessage = null;
        $twoFactorMessageType = 'danger';
        if ($authCsrfInvalid && in_array($token, ['2fa', '2fa_recovery', '2fa_cancel'], true)) {
            $twoFactorMessage = 'The form expired or could not be verified. Reload the page and try again.';
        } elseif (($token === '2fa' || $token === '2fa_recovery') && (($twoFactorResult['ok'] ?? false) !== true)) {
            $reason = (string) ($twoFactorResult['reason'] ?? 'invalid_code');
            $twoFactorMessage = $reason === 'authentication_unavailable'
                ? '2段階認証を確認出来ませんでした。しばらく待ってからもう一度お試しください。'
                : '認証コードを確認して、もう一度お試しください。';
        }
        view_totp_challenge($twoFactorMessage, $twoFactorMessageType);
    }

    /* 未ログイン時 */
    $loginMessage = null;
    $loginMessageType = 'danger';
    $authNotice = app_flash_take('auth_notice');

    if ($authCsrfInvalid) {
        $loginMessage = 'The form expired or could not be verified. Reload the page and try again.';
    } elseif ($token === 'login' && (($resultAuth['ok'] ?? false) !== true)) {
        $loginMessage = 'Login failed. Please check your email address and password.';
    } else {
        $result = filter_input(INPUT_GET, 'result', FILTER_SANITIZE_SPECIAL_CHARS);
        if ($result === 'regist') {
            $loginMessage = 'Registration completed. Sign in with the account you just created.';
            $loginMessageType = 'success';
        } elseif ($result === 'regist_error') {
            $loginMessage = 'Registration could not be completed. Check the email address and try again, or use Sign in if the account already exists.';
        } elseif ($result === 'regist_password') {
            $loginMessage = 'Registration could not be completed. Passwords must be at least ' . AUTH_PASSWORD_MIN_LENGTH . ' characters.';
        } elseif ($result === 'regist_disabled') {
            $loginMessage = 'New account registration is currently disabled.';
            $loginMessageType = 'info';
        } elseif ($authNotice !== null) {
            $loginMessage = $authNotice['message'];
            $loginMessageType = $authNotice['type'];
        }
    }

    view_login($loginMessage, $loginMessageType, REGISTRATION_ENABLED);
    exit;
}

/* RSS Highlight: active Keywordを初期表示用に読み込む。
 * Migration未適用などの場合でもDashboard全体は表示出来るようにする。 */
$feedKeywords = [];
$feedKeywordLoadFailed = false;
try {
    $feedKeywords = feed_keyword_list_user((int) $currentUserId);
} catch (Throwable $exception) {
    $feedKeywordLoadFailed = true;
    error_log('RSS Highlight keyword list failed: ' . $exception::class);
}
$feedKeywordPayload = [
    'available' => !$feedKeywordLoadFailed,
    'keywords' => $feedKeywords,
    'max_keywords' => FEED_KEYWORD_MAX_PER_USER,
    'max_length' => FEED_KEYWORD_MAX_VALUE_LENGTH,
];
$feedKeywordJson = json_encode(
    $feedKeywordPayload,
    JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
);
if (!is_string($feedKeywordJson)) {
    $feedKeywordJson = '{"available":false,"keywords":[],"max_keywords":50,"max_length":64}';
}

/* Headerに表示する現在地: location 0..3 -> tab name 1..4 */
$currentViewName = '';
if (is_int($tabParam)) {
    $tabKey = 'conf_style_tabname' . ($tabParam + 1);
    $currentViewName = trim((string) ($ui[$tabKey] ?? ''));
    if ($currentViewName === '') {
        $currentViewName = 'タブ' . ($tabParam + 1);
    }
} elseif ($tabParam === 'stock') {
    $currentViewName = 'Stock';
}

$navbarBackground = (string) ($ui['conf_style_nav'] ?? 'dark');
$navbarScheme = $navbarBackground === 'light' ? 'light' : 'dark';

/* Stock画面からRSSを追加した場合は、従来どおりタブ1へ登録する */
$addTargetLocation = is_int($tabParam) ? $tabParam : 0;
$addTargetKey = 'conf_style_tabname' . ($addTargetLocation + 1);
$addTargetName = trim((string) ($ui[$addTargetKey] ?? ''));
if ($addTargetName === '') {
    $addTargetName = 'タブ' . ($addTargetLocation + 1);
}
?>


<?php
function search_feed_form_fields(string $prefix): string
{
    $p = $prefix === 'change' ? 'change' : 'register';
    $id = $p === 'change' ? 'Change' : 'Register';
    $categories = '<option value="all">すべて</option>';
    foreach (search_feed_common_categories() as $category) {
        $categories .= '<option value="' . app_html($category) . '">' . app_html($category) . '</option>';
    }
    return '<div class="mb-3"><label class="form-label" for="searchQuery' . $id . '">検索語句</label><input type="text" id="searchQuery' . $id . '" class="form-control ' . $p . 'SearchQuery" maxlength="128" required></div>'
        . '<div class="row g-2"><div class="mb-3 col-6"><label class="form-label">検索範囲</label><select class="form-select ' . $p . 'SearchScope"><option value="owned">自分の登録RSS</option><option value="common">共通RSS</option><option value="both">両方</option></select></div><div class="mb-3 col-6"><label class="form-label">検索条件</label><select class="form-select ' . $p . 'SearchCondition"><option value="or">いずれかを含む（OR）</option><option value="and">すべて含む（AND）</option></select></div></div>'
        . '<div class="mb-3"><label class="form-label">自分のRSS Category</label><select class="form-select ' . $p . 'SearchOwnedCategory"><option value="all" selected>すべて</option><option value="uncategorized">未分類</option></select><div class="form-text">検索範囲が「自分の登録RSS」または「両方」の場合に使用します。</div></div>'
        . '<div class="row g-2"><div class="mb-3 col-6"><label class="form-label">表示件数</label><select class="form-select ' . $p . 'SearchLimit"><option value="5">5件</option><option value="10" selected>10件</option><option value="20">20件</option><option value="30">30件</option></select></div><div class="mb-3 col-6"><label class="form-label">共通RSSカテゴリー</label><select class="form-select ' . $p . 'SearchCategory">' . $categories . '</select><div class="form-text">検索範囲が「共通RSS」または「両方」の場合に使用します。</div></div></div>'
        . '<div class="row g-2"><div class="mb-3 col-md-4"><label class="form-label" for="' . $p . 'SearchWidth">横幅</label><select id="' . $p . 'SearchWidth" class="form-select ' . $p . 'SearchWidth"><option value="1" selected>1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div><div class="mb-3 col-md-4"><label class="form-label" for="' . $p . 'SearchHeight">縦幅</label><select id="' . $p . 'SearchHeight" class="form-select ' . $p . 'SearchHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div><div class="mb-3 col-md-4"><label class="form-label" for="' . $p . 'SearchStyle">見出し色</label><select id="' . $p . 'SearchStyle" class="form-select ' . $p . 'SearchStyle"><option value="success">success</option><option value="primary">primary</option><option value="info">info</option><option value="secondary" selected>secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div></div>';
}
?>

<!-- Navbar -->
<header class="app-header">
<nav class="navbar navbar-expand-lg navbar-<?php echo app_html($navbarScheme); ?> bg-<?php echo app_html($navbarBackground); ?> app-navbar" aria-label="メインナビゲーション">
  <div class="app-navbar-identity">
    <a class="navbar-brand app-navbar-brand" href="./" aria-label="iGuguru ホーム">
      <i class="fas fa-rss-square app-navbar-brand-icon" aria-hidden="true"></i>
      <span class="app-navbar-brand-label">iGuguru</span>
    </a>
    <span class="app-navbar-separator" aria-hidden="true"></span>
    <span class="app-navbar-current">
      <span class="visually-hidden">現在の表示：</span>
      <span class="app-navbar-current-label"><?php echo app_html($currentViewName); ?></span>
    </span>
  </div>

  <?php if (!empty($showVoiceAssistant)): ?>
  <button type="button" class="app-voice-button d-lg-none" data-voice-open data-bs-toggle="modal" data-bs-target="#voiceAssistantModal" aria-controls="voiceAssistantModal" aria-label="音声操作を開く" aria-keyshortcuts="Alt+Shift+V" title="音声操作を開く (Alt+Shift+V)"><i class="fas fa-microphone" aria-hidden="true"></i></button>
  <?php endif; ?>

  <button type="button" class="app-notification-button d-lg-none ms-auto" data-notification-open aria-label="通知センターを開く"><i class="far fa-bell" aria-hidden="true"></i><span class="app-notification-badge" data-notification-badge hidden>0</span></button>

  <button class="navbar-toggler drawer-toggle app-navbar-menu-button" type="button" data-bs-toggle="offcanvas" data-bs-target="#drawerMenu" aria-controls="drawerMenu" aria-expanded="false" aria-label="メニューを開く">
    <i class="fas fa-bars" aria-hidden="true"></i>
  </button>

  <div class="collapse navbar-collapse app-navbar-collapse" id="navbarSupportedContent">
    <ul class="navbar-nav ms-auto app-navbar-links">
    <?php
        for ($navIndex = 1; $navIndex <= 4; $navIndex++) {
            $link = (string) $ui['conf_style_navlink' . $navIndex];
            if ($link === '') {
                continue;
            }
            $icon = (string) $ui['conf_style_navlink_icon' . $navIndex];
            $view = (string) $ui['conf_style_navlink_view' . $navIndex];
            echo '<li class="nav-item">';
            echo '<a class="nav-link app-navbar-link" href="' . app_html($link) . '" target="_blank" rel="noopener noreferrer"><i class="fas fa-' . app_html($icon) . ' fa-fw" aria-hidden="true"></i><span class="app-navbar-link-label">' . app_html($view) . '</span></a>';
            echo '</li>';
        }
    ?>
    </ul>
    <?php if (!empty($showVoiceAssistant)): ?>
  <button type="button" class="app-voice-button me-1" data-voice-open data-bs-toggle="modal" data-bs-target="#voiceAssistantModal" aria-controls="voiceAssistantModal" aria-label="音声操作を開く" aria-keyshortcuts="Alt+Shift+V" title="音声操作を開く (Alt+Shift+V)"><i class="fas fa-microphone" aria-hidden="true"></i></button>
  <?php endif; ?>
    <button type="button" class="app-notification-button me-2" data-notification-open aria-label="通知センターを開く"><i class="far fa-bell" aria-hidden="true"></i><span class="app-notification-badge" data-notification-badge hidden>0</span></button>
    <button class="btn drawer-toggle app-navbar-menu-button app-navbar-menu-button-desktop" type="button" data-bs-toggle="offcanvas" data-bs-target="#drawerMenu" aria-controls="drawerMenu" aria-expanded="false" aria-label="メニューを開く">
      <i class="fas fa-bars" aria-hidden="true"></i>
    </button>
  </div>
</nav><!-- /Navbar -->
</header>


<?php if (!empty($showVoiceAssistant)): ?>
<!-- voice-assistant:begin -->
<?php
// A conservative snapshot. Standby must never refresh the server session.
$standbySeconds = max(0, auth_session_registry_expiry_timestamp((int) ($_SERVER['REQUEST_TIME'] ?? 0)) - time() - 1);
?>
<button type="button" data-voice-standby-quick class="btn btn-sm btn-danger position-fixed bottom-0 start-0 m-2 z-3" hidden>マイク待機を停止</button>
<div class="modal fade voice-assistant-modal" id="voiceAssistantModal" data-voice-owner="<?php echo app_html((string) $currentUserId); ?>" tabindex="-1" aria-labelledby="voiceAssistantTitle" aria-hidden="true">
  <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
    <div class="modal-content">
      <div class="modal-header">
        <h2 class="modal-title fs-5" id="voiceAssistantTitle"><i class="fas fa-microphone me-2" aria-hidden="true"></i>音声操作</h2>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="閉じる"></button>
      </div>
      <div class="modal-body">
        <p class="voice-assistant-state" role="status" aria-live="polite" aria-atomic="true" data-voice-state><i class="fas fa-fw fa-microphone" data-voice-icon aria-hidden="true"></i><span data-voice-label>待機中</span></p>
        <div data-voice-main-top>
          <div data-voice-main-controls class="voice-main-controls">
            <p class="small text-body-secondary mb-1"><i class="fas fa-info-circle me-1" aria-hidden="true"></i>外部音声サービスに音声・文字が送信される場合があります。</p>
            <div class="voice-assistant-controls">
          <button type="button" class="btn btn-primary voice-main-action" data-voice-start disabled><i class="fas fa-fw fa-microphone" data-voice-icon aria-hidden="true"></i><span data-voice-label>同意して音声入力を開始</span></button>
          <button type="button" class="btn btn-outline-secondary" data-voice-stop disabled hidden>停止・確定</button>
          <button type="button" class="btn btn-outline-secondary" data-voice-cancel disabled hidden><i class="fas fa-fw fa-times" aria-hidden="true"></i>中断・破棄</button>
            </div>
          </div>
        </div>
        <div class="mb-2">
          <div class="voice-input-heading">
            <label class="form-label mb-0" for="voiceAssistantResult">入力内容</label>
            <button type="button" class="btn btn-sm btn-outline-secondary voice-clear-action" data-voice-clear disabled hidden><i class="fas fa-fw fa-eraser" aria-hidden="true"></i>消去</button>
          </div>
          <textarea id="voiceAssistantResult" class="form-control" data-voice-result rows="2" maxlength="600" placeholder="例：明日の予定と天気を教えて" aria-describedby="voiceAssistantInputHelp"></textarea>
          <div class="voice-countdown" data-voice-countdown hidden>
            <div class="voice-countdown-track" aria-hidden="true"><div class="voice-countdown-fill" data-voice-countdown-bar></div></div>
            <div class="voice-countdown-meta">
              <span class="small text-body-secondary" data-voice-countdown-text aria-live="off"></span>
              <button type="button" class="btn btn-sm btn-outline-secondary voice-countdown-stop" data-voice-countdown-stop>停止</button>
            </div>
          </div>
          <div class="form-text" id="voiceAssistantInputHelp">文字入力は実行ボタンで処理（600文字まで）。</div>
        </div>
        <div class="voice-assistant-interim small mb-3" data-voice-interim aria-hidden="true"></div>
        <div class="d-flex flex-wrap align-items-center gap-2 mb-2 voice-assistant-context">
          <span class="small text-body-secondary" data-voice-context role="status" hidden></span>
          <button type="button" class="btn btn-sm btn-outline-secondary" data-voice-context-reset hidden>会話条件を消去</button>
        </div>
        <div class="voice-assistant-preview mb-2" data-voice-preview hidden>
          <p class="fw-semibold mb-1" data-voice-preview-title>実行内容</p>
          <div class="text-break" data-voice-analysis role="status" aria-live="polite"></div>
          <p class="small mt-1 mb-0" data-voice-route role="status" aria-live="polite"></p>
        </div>
        <div class="voice-assistant-controls voice-input-actions">
          <button type="button" class="btn btn-primary" data-voice-execute disabled hidden><i class="fas fa-fw fa-check" data-voice-icon aria-hidden="true"></i><span data-voice-label>この内容で実行</span></button>
          <button type="button" class="btn btn-outline-primary" data-voice-confirm disabled hidden><i class="fas fa-fw fa-redo" aria-hidden="true"></i>内容を再確認</button>
        </div>
        <div class="voice-assistant-preview voice-answer-panel" data-voice-answer-panel hidden>
            <p class="fw-semibold mb-1">回答 <span class="small fw-normal text-body-secondary">（取得時点）</span></p>
            <div class="text-break" data-voice-answer role="status" aria-live="polite" style="white-space: pre-wrap;"></div>
            <div class="voice-assistant-controls mt-2"><button type="button" class="btn btn-outline-primary" data-voice-speak disabled><i class="fas fa-fw fa-volume-up" aria-hidden="true"></i>読み上げ</button></div>
        </div>
        <div class="voice-assistant-help">
          <p class="small text-body-secondary mb-1" data-voice-note>入力は保存しません・会話条件は最長2分・防災情報は補助情報</p>
          <details class="small" data-voice-help><summary><i class="fas fa-info-circle me-1" aria-hidden="true"></i>使い方・注意事項</summary>
            <p class="mt-2 mb-1">文字入力・編集時は解析のみ行い、実行ボタンで処理します。音声設定により読み取り専用照会は自動実行・読み上げできます。更新・画面移動は明示確認が必要です。</p>
            <p class="mb-1">天気・交通運行・防災・予定・タスク・未読メール・RSS新着・保存記事件数を照会できます。メモ表示、対応Widgetの更新・表示、タブ切替にも対応。既存Widgetの取得処理を使用し、最新情報の強制取得ではありません。</p>
            <p class="mb-1">外部認識と読み上げは利用確認が必要です。認識方式と読み上げ音声の範囲は独立した設定です。Alt+Shift+Vで起動。</p>
          </details>
        </div>
        <section class="mt-2" data-standby-seconds="<?php echo (int) $standbySeconds; ?>" aria-label="スカイネット">
          <details class="voice-assistant-settings" data-voice-skynet hidden>
            <summary><i class="fas fa-microphone me-1" aria-hidden="true"></i>スカイネット <span class="small fw-normal">呼びかけで質問</span></summary>
            <div class="form-check mt-2 mb-1">
              <input type="checkbox" class="form-check-input" id="voiceWakeCue" data-voice-wake-cue autocomplete="off" aria-describedby="voiceWakeCueHint" checked>
              <label class="form-check-label" for="voiceWakeCue">質問の受付開始時に音を鳴らす</label>
            </div>
            <p class="form-text mt-1 mb-2" id="voiceWakeCueHint">「スカイネット」と呼び、短い音のあとに質問してください。音が鳴らない場合は、返事のあとに少し間を置いてください。</p>
            <div class="form-check mb-1">
              <input type="checkbox" class="form-check-input" id="voiceWakeRecovery" data-voice-wake-recovery autocomplete="off" aria-describedby="voiceWakeRecoveryHint" disabled>
              <label class="form-check-label" for="voiceWakeRecovery">質問を理解できないときに別の候補を使う</label>
            </div>
            <p class="form-text mt-1 mb-2" id="voiceWakeRecoveryHint">呼びかけ後、第1候補と同じ対象の照会に絞れる場合だけ使います。更新・画面操作には使いません。待機を停止するとオフに戻ります。</p>
            <div class="form-check mb-1">
              <input type="checkbox" class="form-check-input" id="voiceWakeDiagnostics" data-voice-wake-diagnostics autocomplete="off" aria-describedby="voiceWakeDiagnosticsHint">
              <label class="form-check-label" for="voiceWakeDiagnostics">認識候補を表示（診断用）</label>
            </div>
            <p class="form-text mt-1 mb-2" id="voiceWakeDiagnosticsHint">直近の質問を区間ごとに最大3候補まで表示します。表示だけをオンにした場合は第1候補だけを使います。候補は保存せず、画面を閉じると消えます。</p>
            <div data-voice-standby-configuration>
              <div data-voice-standby-file>
                <label class="form-label fw-semibold" for="voiceStandbyProfile">本人用JSONを選択</label>
                <input class="form-control" type="file" id="voiceStandbyProfile" data-voice-standby-profile accept=".json,application/json" autocomplete="off" aria-describedby="voiceProfileHint voiceProfileState" disabled>
                <p class="form-text mt-1 mb-2" id="voiceProfileHint">Mic Standby P4.1〜4.3・P4.5系の private-profile を使います。保存せずに開始することもできます。</p>
              </div>
              <div class="mb-2" data-voice-standby-storage hidden>
                <p class="small fw-semibold mb-1" id="voiceProfileState" data-voice-standby-stored role="status"></p>
                <div class="d-flex flex-wrap gap-2">
                  <button type="button" class="btn btn-sm btn-outline-primary" data-voice-standby-save disabled>このブラウザーに保存</button>
                  <button type="button" class="btn btn-sm btn-outline-secondary" data-voice-standby-change hidden>別のJSONを選択</button>
                  <button type="button" class="btn btn-sm btn-outline-danger" data-voice-standby-forget hidden>保存分を削除</button>
                </div>
                <p class="form-text mt-1 mb-2" data-voice-standby-privacy>保存すると声の特徴データがログアウト後もこのブラウザーに残り、次回から同じアカウントで自動的に読み込みます。共有端末では保存をお控えください。</p>
              </div>
              <p class="form-text mt-1 mb-2">マイクは開始時に起動します。待機中の音声は保存せず、待機音声と本人用JSONは外部に送信しません。</p>
              <div class="form-check">
                <input type="checkbox" class="form-check-input" id="voiceStandbySpeed" data-voice-standby-speed autocomplete="off" aria-describedby="voiceStandbySpeedHint" disabled>
                <label class="form-check-label fw-semibold" for="voiceStandbySpeed">ゆっくりした呼びかけを補正する</label>
              </div>
              <p class="form-text mt-1 mb-2" id="voiceStandbySpeedHint">長さと声の特徴が近い登録例が2件以上あるときに、長さによる減点を軽くします。似た言葉に反応するときはオフでお試しください。</p>
              <div class="form-check">
                <input type="checkbox" class="form-check-input" id="voiceStandbyBackground" data-voice-standby-background autocomplete="off" aria-describedby="voiceBackgroundNote">
                <label class="form-check-label fw-semibold" for="voiceStandbyBackground">別タブで作業中も音声で応答する</label>
              </div>
              <p class="form-text mt-1 mb-2" id="voiceBackgroundNote">オンにすると、このページが非表示の間も質問を聞き取り、予定や未読の件数などを声に出します。オフなら別タブでは検出のみです。</p>
              <p class="form-text mt-1 mb-2" data-voice-standby-options role="status" hidden>速度補正と別タブ応答の設定は、本人用JSONと別に、このブラウザーに自動保存します。</p>
              <p id="voiceStandbyNote" class="small mb-2">待機中はマイクを使用し、呼びかけ後に質問を自動で処理して回答を読み上げます。誤検出でも質問音声や読み上げる文字が外部の音声サービスに送信される場合があります。</p>
              <div class="voice-assistant-controls">
                <button type="button" class="btn btn-primary w-100" data-voice-standby-arm aria-describedby="voiceStandbyNote" disabled>同意して呼びかけ待機を開始<span class="text-nowrap" data-voice-standby-background-label hidden>（別タブ応答あり）</span></button>
              </div>
              <p class="form-text mt-1 mb-1">同意は停止・再読み込みまで有効です。通常の音声設定は変わりません。</p>
            </div>
          </details>
          <p class="small fw-semibold mb-1" data-voice-standby-status role="status"></p>
          <p class="form-text mt-1 mb-2" data-voice-wake-timing hidden></p>
          <p class="small fw-semibold mb-2" data-voice-wake-choice hidden></p>
          <div class="voice-assistant-controls"><button type="button" class="btn btn-danger w-100" data-voice-standby-stop hidden>マイク待機を停止</button></div>
          <details class="voice-assistant-settings mt-2 small" data-voice-wake-candidates hidden>
            <summary></summary>
            <div class="text-break"></div>
          </details>
        </section>
        <details class="voice-assistant-settings mt-2" data-voice-settings>
          <summary><i class="fas fa-cog me-1" aria-hidden="true"></i>通常の音声設定</summary>
          <p class="small mt-2">認識方式・声・音量・待ち時間はスカイネットと共通です。GPT Widgetの音声入力には影響しません。</p>
          <fieldset data-voice-settings-fields>
        <div class="form-check mb-3">
          <input class="form-check-input" type="checkbox" id="voiceAssistantConsent" data-voice-consent>
          <label class="form-check-label" for="voiceAssistantConsent">音声や読み上げる文字がブラウザーの音声サービスに送信される場合があることを確認しました。</label>
        </div>
            <div class="mb-2"><label class="form-label" for="voiceRemember">通常の音声操作での利用確認</label><select class="form-select" id="voiceRemember" data-voice-remember><option value="no">パネルを開くたびに確認</option><option value="yes">このブラウザーに記憶</option></select></div>
            <div class="mb-2"><button type="button" class="btn btn-outline-primary" data-voice-test disabled><i class="fas fa-volume-up me-1" aria-hidden="true"></i>読み上げテスト</button></div>
            <div class="mb-2"><label class="form-label" for="voiceEnabled">共通音声操作</label><select class="form-select" id="voiceEnabled" data-voice-enabled><option value="on">有効</option><option value="off">無効</option></select></div>
            <div class="mb-2"><label class="form-label" for="voiceRecognitionMode">音声認識方式</label><select class="form-select" id="voiceRecognitionMode" data-voice-recognition-mode><option value="standard">ブラウザー標準</option><option value="prefer">ローカル優先</option><option value="local">ローカル限定</option><option value="off">音声認識無効</option></select></div>
            <p class="form-text">設定保存後に適用します。ローカル優先は別途同意した場合だけ外部認識へ切り替えます。ローカル限定は外部認識へ切り替えません。音声認識無効でも文字入力・読み上げは利用できます。</p>
            <p class="small" data-voice-pack-state role="status" hidden></p>
            <div class="voice-assistant-controls mb-2"><button type="button" class="btn btn-outline-secondary" data-voice-pack-check disabled hidden>端末内認識を再確認</button><button type="button" class="btn btn-outline-secondary" data-voice-pack-install disabled hidden>日本語言語パックを取得</button></div>
            <p class="form-text">言語パックの取得にはブラウザーの通信・保存容量が必要な場合があります。</p>
            <div class="form-check mb-2"><input class="form-check-input" type="checkbox" id="voiceAutoSubmit" data-voice-auto-submit><label class="form-check-label" for="voiceAutoSubmit">音声認識完了後に照会を自動実行</label></div>
            <div class="mb-2"><label class="form-label" for="voiceSilence">発話終了後の待ち時間</label><select class="form-select" id="voiceSilence" data-voice-silence><option value="500">0.5秒</option><option value="1000">1秒</option><option value="1500" selected>1.5秒</option><option value="2000">2秒</option><option value="2500">2.5秒</option><option value="3000">3秒</option></select></div>
            <p class="form-text">ブラウザーの発話終了通知を利用します。ブラウザーが先に認識を終了する場合もあります。</p>
            <div class="mb-2"><label class="form-label" for="voiceAutoDelay">自動実行までの確認時間</label><select class="form-select" id="voiceAutoDelay" data-voice-auto-delay><option value="1000">1秒</option><option value="2000">2秒</option><option value="3000" selected>3秒</option><option value="5000">5秒</option><option value="10000">10秒</option></select></div>
            <p class="form-text">認識完了後に確認時間を表示します。入力欄を操作するか停止を押すと手動実行になります。更新・画面移動は自動実行しません。</p>
            <div class="form-check mb-2"><input class="form-check-input" type="checkbox" id="voiceAutoSpeak" data-voice-auto-speak><label class="form-check-label" for="voiceAutoSpeak">音声照会の回答を自動読み上げ</label></div>
            <p class="form-text">読み上げには利用確認が必要です。音声・文字入力の設定とは独立しています。</p>
            <div class="mb-2"><label class="form-label" for="voiceLocalOnly">読み上げ音声の範囲</label><select class="form-select" id="voiceLocalOnly" data-voice-local><option value="any">端末内音声を優先</option><option value="local">端末内音声のみ</option></select></div>
            <p class="form-text">読み上げ音声の設定です。上の音声認識方式とは独立しています。</p>
            <div class="mb-2"><label class="form-label" for="voiceSelected">日本語の読み上げ音声</label><select class="form-select" id="voiceSelected" data-voice-selected><option value="">自動選択</option></select></div>
            <div class="mb-2"><label class="form-label" for="voiceVolume">音量（%）</label><input class="form-control" id="voiceVolume" data-voice-volume type="number" min="0" max="100" step="5" value="100"></div>
            <div class="mb-2"><label class="form-label" for="voiceRate">速度（倍）</label><input class="form-control" id="voiceRate" data-voice-rate type="number" min="0.5" max="2" step="0.1" value="1"></div>
            <div class="mb-2"><label class="form-label" for="voicePitch">音程</label><input class="form-control" id="voicePitch" data-voice-pitch type="number" min="0.5" max="2" step="0.1" value="1"></div>
            <div class="voice-assistant-controls"><button type="button" class="btn btn-primary" data-voice-save>設定を保存</button><button type="button" class="btn btn-outline-secondary" data-voice-reset>初期設定に戻す</button></div>
          </fieldset>
          <div class="mt-3 border-top pt-2">
            <p class="fw-semibold mb-1">動作テスト</p>
            <div class="voice-assistant-controls">
              <button type="button" class="btn btn-outline-primary" data-voice-wake-test aria-describedby="wakeTrialNote" disabled>ボタンで応答を試す</button>
              <button type="button" class="btn btn-outline-secondary" data-voice-standby-start aria-describedby="wakeTrialNote" disabled>マイク待機だけを試す</button>
            </div>
            <p id="wakeTrialNote" class="form-text mb-1">応答テストは通常の音声設定で質問を1回受け付けます。マイク待機テストでは停止までマイクを使います。どちらも呼びかけは検出しません。</p>
            <p class="small mb-0" data-voice-wake-status role="status"></p>
          </div>
          <p class="small mt-2 mb-0" data-voice-settings-status role="status" aria-live="polite"></p>
        </details>
      </div>
    </div>
  </div>
</div>
<!-- voice-assistant:end -->
<?php endif; ?>

<div class="modal fade notification-center-modal" id="notificationCenterModal" tabindex="-1" aria-labelledby="notificationCenterModalLabel" aria-hidden="true">
  <div class="modal-dialog modal-dialog-scrollable modal-lg">
    <div class="modal-content">
      <div class="modal-header">
        <h2 class="modal-title fs-5" id="notificationCenterModalLabel"><i class="far fa-bell me-2" aria-hidden="true"></i>通知センター</h2>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="閉じる"></button>
      </div>
      <div class="modal-body">
        <div class="d-flex justify-content-end mb-2"><button type="button" class="btn btn-sm btn-outline-secondary" id="notificationMarkAllRead">すべて既読</button></div>
        <div id="notificationCenterStatus" class="notification-center-status" role="status" aria-live="polite" hidden></div>
        <div id="notificationCenterList" class="notification-center-list"></div>
        <div id="notificationCenterEmpty" class="notification-center-empty" hidden>現在の通知はありません。</div>
      </div>
    </div>
  </div>
</div>

<div id="app-notice" class="app-notice alert" role="status" aria-live="polite" aria-atomic="true" tabindex="-1" hidden></div>

<!-- 記事Actions: 通常RSS / Search Feed / Stockで共通利用 -->
<div id="articleActionsMenu" class="article-actions-menu" role="menu" aria-label="記事Actions" hidden>
    <button type="button" class="article-actions-item article-action-reader" role="menuitem">
        <i class="fas fa-book-open fa-fw" aria-hidden="true"></i><span>Readerで読む</span>
    </button>
    <?php if (openai_widget_allowed_user((int) $currentUserId)) { ?>
    <button type="button" class="article-actions-item article-action-openai" role="menuitem">
        <i class="far fa-comment fa-fw" aria-hidden="true"></i><span>記事をGPTに聞く</span>
    </button>
    <?php } ?>
    <button type="button" class="article-actions-item article-action-stock" role="menuitem">
        <i class="far fa-bookmark fa-fw" aria-hidden="true"></i><span>Stockへ保存</span>
    </button>
    <button type="button" class="article-actions-item article-action-copy" role="menuitem">
        <i class="far fa-copy fa-fw" aria-hidden="true"></i><span>URLをコピー</span>
    </button>
    <button type="button" class="article-actions-item article-action-x" role="menuitem">
        <i class="fab fa-twitter fa-fw" aria-hidden="true"></i><span>Xへ投稿</span>
    </button>
    <button type="button" class="article-actions-item article-action-task" role="menuitem">
        <i class="fas fa-tasks fa-fw" aria-hidden="true"></i><span>Taskへ追加</span>
    </button>
    <div class="article-actions-separator article-action-stock-only" role="separator" hidden></div>
    <button type="button" class="article-actions-item article-action-stock-remove article-action-stock-only" role="menuitem" hidden>
        <i class="far fa-bookmark fa-fw" aria-hidden="true"></i><span>Stock解除</span>
    </button>
</div>

<?php if (openai_widget_allowed_user((int) $currentUserId)) { require dirname(__DIR__) . '/app/view/article_openai.php'; } ?>
<?php require dirname(__DIR__) . '/app/view/dashboard_widgets.php'; ?>

<?php require dirname(__DIR__) . '/app/view/dashboard_modals.php'; ?>

<!-- Top Page -->
<p id="page-top">
    <a href="#main-content" aria-label="ページ先頭へ移動">
        <i class="fas fa-arrow-circle-up fa-2x" aria-hidden="true"></i>
        <span class="page-top-label" aria-hidden="true"><span>ページ</span><span>上部</span></span>
    </a>
</p>


<footer class="text-center text-muted small py-3" data-app-version>
    iGuguru &middot; <?php echo htmlspecialchars(APP_VERSION_LABEL, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
</footer>

<nav class="offcanvas offcanvas-end drawer-nav" id="drawerMenu" tabindex="-1" aria-labelledby="drawerMenuLabel">
    <ul class="drawer-menu">
        <li class="drawer-brand">
            <span class="drawer-brand-main">
                <i class="fas fa-rss-square text-primary drawer-brand-icon" aria-hidden="true"></i>
                <span class="drawer-brand-label" id="drawerMenuLabel"><strong>iGuguru</strong></span>
            </span>
            <button type="button" class="btn-close drawer-close" data-bs-dismiss="offcanvas" aria-label="メニューを閉じる"></button>
        </li>

        <!-- Display -->
        <li class="drawer-section-title"><i class="far fa-copy fa-fw" aria-hidden="true"></i><span>表示</span></li>
        <?php for ($tabLocation = 0; $tabLocation <= 3; $tabLocation++): ?>
            <?php
                $tabLabelKey = 'conf_style_tabname' . ($tabLocation + 1);
                $isCurrentTab = $tabParam === $tabLocation;
            ?>
            <li>
                <a href="./?tab=<?php echo $tabLocation; ?>" class="text-muted drawer-item<?php echo $isCurrentTab ? ' drawer-item-current' : ''; ?>"<?php echo $isCurrentTab ? ' aria-current="page"' : ''; ?>>
                    <span class="drawer-item-icon"><i class="far fa-newspaper fa-fw" aria-hidden="true"></i></span>
                    <span class="drawer-item-label"><?php echo app_html($ui[$tabLabelKey] ?? ''); ?></span>
                </a>
            </li>
        <?php endfor; ?>
        <?php $isCurrentStock = $tabParam === 'stock'; ?>
        <li>
            <a href="./stock" class="text-muted drawer-item<?php echo $isCurrentStock ? ' drawer-item-current' : ''; ?>"<?php echo $isCurrentStock ? ' aria-current="page"' : ''; ?>>
                <span class="drawer-item-icon"><i class="fas fa-clipboard-list fa-fw" aria-hidden="true"></i></span>
                <span class="drawer-item-label">Stock一覧</span>
            </a>
        </li>

        <!-- Widget -->
        <li class="drawer-section-title"><i class="fas fa-th-large fa-fw" aria-hidden="true"></i><span>Widget追加</span></li>
        <?php if ($showOpenaiWidget): ?>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-widget-category="utility" data-openai-add="<?php echo $addTargetLocation; ?>"><span class="drawer-item-icon"><i class="fas fa-comment-dots fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">GPT Widget</span></button></li>
        <?php endif; ?>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerContent"><span class="drawer-item-icon"><i class="fas fa-rss fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">RSS追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerSearchFeed"><span class="drawer-item-icon"><i class="fas fa-search fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Search Feed追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerTaskWidget"><span class="drawer-item-icon"><i class="fas fa-tasks fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Task追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerCalendarWidget"><span class="drawer-item-icon"><i class="far fa-calendar-alt fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Calendar追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerLinksWidget"><span class="drawer-item-icon"><i class="fas fa-link fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Links追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerWeatherWidget"><span class="drawer-item-icon"><i class="fas fa-cloud-sun fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Weather追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerTrafficWidget"><span class="drawer-item-icon"><i class="fas fa-bus fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Traffic追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerDisasterWidget"><span class="drawer-item-icon"><i class="fas fa-shield-alt fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Disaster追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerGameWidget"><span class="drawer-item-icon"><i class="fas fa-chess-knight fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Game追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerClock"><span class="drawer-item-icon"><i class="far fa-clock fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Clock追加</span></button></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#registerMemo"><span class="drawer-item-icon"><i class="far fa-sticky-note fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">Memo追加</span></button></li>

        <!-- Customize -->
        <li class="drawer-section-title"><i class="fas fa-sliders-h fa-fw" aria-hidden="true"></i><span>カスタマイズ</span></li>
        <li><a href="./settings#tabs" class="text-muted drawer-item"><span class="drawer-item-icon"><i class="fas fa-clone fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">タブ表示変更</span></a></li>
        <li><a href="./settings#display" class="text-muted drawer-item"><span class="drawer-item-icon"><i class="fas fa-cogs fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">表示設定</span></a></li>
        <li><a href="./settings#highlight" class="text-muted drawer-item"><span class="drawer-item-icon"><i class="fas fa-highlighter fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">RSS Highlight</span></a></li>

        <?php
            $drawerNavbarLinks = [];
            for ($navIndex = 1; $navIndex <= 4; $navIndex++) {
                $link = (string) $ui['conf_style_navlink' . $navIndex];
                if ($link === '') {
                    continue;
                }
                $drawerNavbarLinks[] = [
                    'href' => $link,
                    'icon' => (string) $ui['conf_style_navlink_icon' . $navIndex],
                    'label' => (string) $ui['conf_style_navlink_view' . $navIndex],
                ];
            }
        ?>
        <?php if ($drawerNavbarLinks !== []): ?>
            <!-- User links: Navbar displays these on PC, Drawer displays these below 992px -->
            <li class="drawer-section-title drawer-mobile-links"><i class="fas fa-link fa-fw" aria-hidden="true"></i><span>リンク</span></li>
            <?php foreach ($drawerNavbarLinks as $drawerNavbarLink): ?>
                <li class="drawer-mobile-links">
                    <a class="text-muted drawer-item" href="<?php echo app_html($drawerNavbarLink['href']); ?>" target="_blank" rel="noopener noreferrer">
                        <span class="drawer-item-icon"><i class="fas fa-<?php echo app_html($drawerNavbarLink['icon']); ?> fa-fw" aria-hidden="true"></i></span>
                        <span class="drawer-item-label"><?php echo app_html($drawerNavbarLink['label']); ?></span>
                    </a>
                </li>
            <?php endforeach; ?>
        <?php endif; ?>

        <!-- Account -->
        <li class="drawer-section-title"><i class="fas fa-user fa-fw" aria-hidden="true"></i><span>Account</span></li>
        <li><button type="button" class="btn btn-link text-muted drawer-menu-action drawer-item" data-drawer-modal-target="#accountSettings"><span class="drawer-item-icon"><i class="fas fa-user-cog fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">アカウント設定</span></button></li>
        <li>
            <form method="post" action="./logout.php" class="drawer-logout-form">
                <input type="hidden" name="csrf_token" value="<?php echo htmlspecialchars(app_csrf_token(), ENT_QUOTES, 'UTF-8'); ?>">
                <button type="submit" class="btn btn-link text-muted drawer-logout-button drawer-item"><span class="drawer-item-icon"><i class="fas fa-sign-out-alt fa-fw" aria-hidden="true"></i></span><span class="drawer-item-label">ログアウト</span></button>
            </form>
        </li>
    </ul>
</nav>

<!-- RSS Highlight: HTMLへ実行可能コードとして埋め込まずJSONデータとして渡す -->
<script type="application/json" id="rssHighlightKeywordData"><?php echo $feedKeywordJson; ?></script>

<!-- Bootstrap -->
<script src="<?php echo htmlspecialchars(app_asset_url('js/jquery-3.7.1.min.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/bootstrap.bundle-5.3.8.min.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/game-widget.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<?php $dashboardBundleGames = 'js/dashboard-games.bundle.' . APP_ASSET_REVISION . '.js'; ?>
<?php if (is_file(__DIR__ . '/' . $dashboardBundleGames)): ?>
<script src="<?php echo app_html(app_asset_url($dashboardBundleGames)); ?>"></script>
<?php else: ?>
<!-- dashboard-bundle:games:begin -->
<script src="<?php echo htmlspecialchars(app_asset_url('js/mini-game.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/lights-out.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/cursor-field.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/game-2048.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/reversi.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/clock-timer.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-core.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<!-- dashboard-bundle:games:end -->
<?php endif; ?>
<?php if (openai_widget_allowed_user((int) $currentUserId)) { ?>
<script src="<?php echo app_html(app_asset_url('js/article-openai.js')); ?>"></script>
<?php } ?>
<?php if ($currentUserId !== null): ?>
<script src="<?php echo app_html(app_asset_url('js/voice-standby.js')); ?>"></script>
<?php endif; ?>
<?php if ($showVoiceAssistant): ?>
<script src="<?php echo app_html(app_asset_url('js/voice-audio.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-engine.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-synthesis.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-settings.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-input.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-parser.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-router.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-weather.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-traffic.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-disaster.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-widgets.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-dashboard.js')); ?>"></script>
<script src="<?php echo app_html(app_asset_url('js/voice-assistant.js')); ?>"></script>
<?php endif; ?>
<?php if ($showOpenaiWidget): ?>
<script src="<?php echo app_html(app_asset_url('js/openai-widget.js')); ?>"></script>
<?php endif; ?>
<?php $dashboardBundleControllers = 'js/dashboard-controllers.bundle.' . APP_ASSET_REVISION . '.js'; ?>
<?php if (is_file(__DIR__ . '/' . $dashboardBundleControllers)): ?>
<script src="<?php echo app_html(app_asset_url($dashboardBundleControllers)); ?>"></script>
<?php else: ?>
<!-- dashboard-bundle:controllers:begin -->
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-task.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/memo-markdown.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/memo-editor.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/memo-management.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-memo.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-game.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-clock.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<!-- dashboard-bundle:controllers:end -->
<?php endif; ?>
<?php $dashboardBundleFeeds = 'js/dashboard-feeds.bundle.' . APP_ASSET_REVISION . '.js'; ?>
<?php if (is_file(__DIR__ . '/' . $dashboardBundleFeeds)): ?>
<script src="<?php echo app_html(app_asset_url($dashboardBundleFeeds)); ?>"></script>
<?php else: ?>
<!-- dashboard-bundle:feeds:begin -->
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-feed-render.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-feed-title.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-feed-fetch.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-search-feed.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-widget-order.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-tab-swipe.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-article-menu-position.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-article-menu.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-article-share.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-article-stock.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-article-task.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard-article-reader.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/dashboard.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<!-- dashboard-bundle:feeds:end -->
<?php endif; ?>
<?php $dashboardBundleAccount = 'js/dashboard-account.bundle.' . APP_ASSET_REVISION . '.js'; ?>
<?php if (is_file(__DIR__ . '/' . $dashboardBundleAccount)): ?>
<script src="<?php echo app_html(app_asset_url($dashboardBundleAccount)); ?>"></script>
<?php else: ?>
<!-- dashboard-bundle:account:begin -->
<script src="<?php echo htmlspecialchars(app_asset_url('js/search-feed-owned-category.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/notification-center.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/totp-qr.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/account-2fa.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<!-- dashboard-bundle:account:end -->
<?php endif; ?>
<script src="<?php echo htmlspecialchars(app_asset_url('js/memo-counter.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<?php $dashboardBundleUtility = 'js/dashboard-utility.bundle.' . APP_ASSET_REVISION . '.js'; ?>
<?php if (is_file(__DIR__ . '/' . $dashboardBundleUtility)): ?>
<script src="<?php echo app_html(app_asset_url($dashboardBundleUtility)); ?>"></script>
<?php else: ?>
<!-- dashboard-bundle:utility:begin -->
<script src="<?php echo htmlspecialchars(app_asset_url('js/utility-widgets.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/disaster-widget.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/disaster-status.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<script src="<?php echo htmlspecialchars(app_asset_url('js/connection-monitor.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
<!-- dashboard-bundle:utility:end -->
<?php endif; ?>
<script src="<?php echo htmlspecialchars(app_asset_url('js/calendar.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>



</body>
</html>
