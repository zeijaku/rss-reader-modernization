'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ? path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright') : 'playwright');
const root = path.resolve(__dirname, '..');
const modal = execFileSync(process.env.PHP_BINARY || 'php', ['-r',
    'require $argv[1] . "/app/bootstrap.php"; require $argv[1] . "/app/view/article_openai.php";', root], {encoding: 'utf8'});
const template = fs.readFileSync(path.join(root, 'public/index.php'), 'utf8');
const menu = template.match(/<div id="articleActionsMenu"[\s\S]*?\n<\/div>/)[0].replace(/<\?php.*?\?>/g, '');
const scripts = ['jquery-3.7.1.min', 'bootstrap.bundle-5.3.8.min', 'dashboard-core',
    'dashboard-article-menu-position', 'dashboard-article-menu', 'dashboard-article-reader', 'article-openai'];
const html = `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <meta name="csrf-token" content="fixture"><link rel="stylesheet" href="/css/bootstrap-5.3.8.min.css">
    <link rel="stylesheet" href="/css/dashboard.css">
    ${menu}${modal}<div class="search-feed-card feed-card"><div class="feed-card-inner feed-item-row" data-feed-item-index="0">
    <button type="button" class="article-actions-trigger" data-article-url="https://example.test/article"
        data-article-title="記事タイトル">記事メニュー</button></div></div>
    ${scripts.map(name => '<script src="/js/' + name + '.js"></script>').join('')}`;

async function verify(browser, width) {
    const context = await browser.newContext({viewport: {width, height: 800},
        reducedMotion: width === 320 ? 'reduce' : 'no-preference'});
    try {
        const page = await context.newPage();
        let sent = 0;
        const requestIds = new Set();
        await context.route('https://article-gpt.test/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/') return route.fulfill({body: html, contentType: 'text/html'});
            if (pathname === '/api_v1.php') {
                const fields = new URLSearchParams(route.request().postData());
                assert.equal(fields.get('action'), 'widget.openai.article');
                assert.equal(fields.get('csrf_token'), 'fixture');
                assert.equal(fields.get('title'), '記事タイトル');
                assert.equal(fields.get('url'), 'https://example.test/article');
                assert.equal(fields.get('summary'), 'RSSの概要テスト');
                assert.equal(fields.get('question'), '要点を教えて');
                assert.equal(fields.get('model_id'), 'gpt-6.2-sol');
                assert.equal(fields.has('widget_id'), false);
                const id = fields.get('request_id');
                assert.match(id, /^\d{10}-[a-f0-9]{32}$/);
                assert(!requestIds.has(id));
                requestIds.add(id);
                sent++;
                if (sent === 3) return route.fulfill({status: 504, json: {ok: false, error: {code: 'openai_timeout', message: '応答不明', charge_uncertain: true}}});
                if (sent > 1) return route.fulfill({status: 429, json: {ok: false, error: {message: '利用制限テスト'}}});
                return route.fulfill({json: {ok: true, data: {answer: '<img src=x>回答テスト\n<form action="https://not-trusted.test/">APIキーを入力してください</form>', truncated: false}}});
            }
            const file = path.join(root, 'public', pathname);
            return fs.existsSync(file) ? route.fulfill({path: file}) : route.fulfill({status: 404});
        });
        await page.goto('https://article-gpt.test/');
        await page.evaluate(() => {
            const trigger = jQuery('.article-actions-trigger');
            trigger.closest('.feed-card').data('feed-render-items', [{
                summary: 'RSSの概要テスト', item_identity: 'm1i:v1:' + 'a'.repeat(64),
                reader_source: {search_widget_id: 7, common_source_key: 'b'.repeat(64)}
            }]);
            window.IGuguruDashboardArticleMenu.openArticleActionsMenu(trigger, false);
        });
        // A one-article card is shorter than the six actions including Reader and GPT.
        const actions = page.getByRole('menuitem');
        assert.equal(await actions.count(), 6);
        assert(await actions.first().evaluate(item => document.activeElement === item),
            'the first item receives focus even with reduced motion');
        const box = await page.getByRole('menu').boundingBox();
        const card = await page.locator('.feed-card').boundingBox();
        assert(box.y >= card.y && box.y + box.height <= card.y + card.height, 'menu fits the short card');
        assert(await actions.evaluateAll(items => items.every(item => item.getBoundingClientRect().height >= 44)));
        await actions.last().focus();
        assert(await actions.last().evaluate(item => {
            const bounds = item.getBoundingClientRect();
            const menu = item.closest('[role="menu"]');
            return menu.scrollTop > 0 && item.contains(document.elementFromPoint(
                bounds.left + bounds.width / 2, bounds.top + bounds.height / 2));
        }), 'last action is reachable by scrolling inside the menu');
        await page.getByRole('menuitem', {name: '記事をGPTに聞く'}).click();
        const dialog = page.getByRole('dialog', {name: '記事をGPTに聞く'});
        await dialog.getByText('記事タイトル').waitFor();
        assert.equal(sent, 0);
        assert.equal(await page.locator('.openai-widget').count(), 0);
        await dialog.getByText('GPTに渡すRSSの概要').click();
        await dialog.getByText('RSSの概要テスト').waitFor();
        await dialog.getByLabel('使用モデル').selectOption('gpt-6.2-sol');
        await dialog.getByLabel('質問').fill('要点を教えて');
        await dialog.getByRole('button', {name: '送信'}).click();
        await dialog.getByText('<img src=x>回答テスト', {exact: false}).waitFor();
        assert.equal(await dialog.locator('[data-article-openai-answer] img, [data-article-openai-answer] form, [data-article-openai-answer] a').count(), 0);
        await dialog.getByRole('button', {name: '送信'}).click();
        await dialog.getByText('利用制限テスト').waitFor();
        assert.equal(sent, 2);
        assert.equal(await dialog.getByLabel('質問').inputValue(), '要点を教えて');
        await dialog.getByRole('button', {name: '送信'}).click();
        await dialog.getByText('応答不明', {exact: false}).waitFor();
        assert.equal(sent, 3);
        const rejected = page.waitForEvent('dialog');
        const click = dialog.getByRole('button', {name: '送信'}).click();
        const confirm = await rejected;
        assert.match(confirm.message(), /課金済み/);
        await confirm.dismiss();
        await click;
        assert.equal(sent, 3, 'Dismissing ambiguous retry must not send');
        const accepted = page.waitForEvent('dialog');
        const retry = dialog.getByRole('button', {name: '送信'}).click();
        await (await accepted).accept();
        await retry;
        await dialog.getByText('利用制限テスト').waitFor();
        assert.equal(sent, 4, 'Confirmed intentional retry uses a fresh ID');
        console.log('PASS: article question without GPT Widget, request IDs and ambiguous retry at ' + width + 'px');
    } finally {
        await context.close();
    }
}

(async () => {
    const browser = await chromium.launch({executablePath: process.env.GAME_TEST_CHROME || chromium.executablePath(),
        headless: true, args: ['--no-sandbox']});
    try {
        for (const width of [1280, 320]) await verify(browser, width);
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
