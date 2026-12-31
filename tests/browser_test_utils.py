"""Use the selected Chrome for the two Python Dashboard browser checks."""
import os
import shutil


def unavailable(reason):
    if os.environ.get('RSS_REQUIRE_BROWSER_TESTS') == '1':
        raise SystemExit('FAIL: ' + reason)
    print('SKIP: ' + reason)
    raise SystemExit(0)


try:
    from playwright.sync_api import sync_playwright
except ModuleNotFoundError as error:
    if error.name != 'playwright':
        raise
    unavailable('Playwright Python package is unavailable.')

chromium = (os.environ.get('GAME_TEST_CHROME') or shutil.which('chromium')
            or shutil.which('chromium-browser') or shutil.which('google-chrome'))
if not chromium:
    unavailable('Chromium executable is unavailable.')
