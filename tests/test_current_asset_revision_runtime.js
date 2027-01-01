'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const os = require('os');
const {execFileSync} = require('child_process');

const root = path.resolve(__dirname, '..');
const cameraSource = fs.readFileSync(path.join(root, 'public/js/camera-video-streaming.js'), 'utf8');
const rssSource = fs.readFileSync(path.join(root, 'public/js/rss-management.js'), 'utf8');
let passed = 0;
let failed = 0;

function check(condition, message) {
    if (condition) {
        passed += 1;
        process.stdout.write('PASS: ' + message + '\n');
        return;
    }
    failed += 1;
    process.stderr.write('FAIL: ' + message + '\n');
}

function jqueryChain() {
    const chain = {
        length: 0,
        addClass() { return chain; },
        append() { return chain; },
        appendTo() { return chain; },
        attr() { return chain; },
        each() { return chain; },
        empty() { return chain; },
        find() { return chain; },
        first() { return chain; },
        get() { return null; },
        insertAfter() { return chain; },
        is() { return false; },
        off() { return chain; },
        on() { return chain; },
        prop() { return chain; },
        removeClass() { return chain; },
        text() { return chain; }
    };
    return chain;
}

function runCamera(scriptSrc) {
    const styles = [];
    const documentObject = {
        currentScript: {src: scriptSrc},
        head: {
            appendChild(node) { styles.push(node.href); }
        },
        createElement(tagName) { return {tagName: String(tagName).toUpperCase(), setAttribute() {}}; },
        getElementById() { return null; },
        querySelector() { return null; }
    };
    const windowObject = {location: {protocol: 'https:'}, setTimeout() {}};
    function $(value) {
        if (typeof value === 'function') {
            value();
        }
        return jqueryChain();
    }
    vm.runInNewContext(cameraSource, {
        document: documentObject,
        window: windowObject,
        jQuery: $,
        encodeURIComponent,
        console
    }, {filename: 'camera-video-streaming.js'});
    return styles;
}

function runRss(scriptSrc) {
    const scripts = [];
    const documentObject = {
        currentScript: {src: scriptSrc},
        createElement() { return {}; }
    };
    function $() { return jqueryChain(); }
    $.extend = Object.assign;
    $.ajax = function () { return jqueryChain(); };
    $.getScript = function (url) {
        scripts.push(url);
        return {
            done(callback) {
                callback();
                return this;
            }
        };
    };
    vm.runInNewContext(rssSource, {
        document: documentObject,
        window: {URL: {createObjectURL() {}, revokeObjectURL() {}}, setTimeout() {}},
        jQuery: $,
        FormData: function () {},
        Blob: function () {},
        encodeURIComponent,
        console
    }, {filename: 'rss-management.js'});
    return scripts;
}

const revision = '1.35.3';
const cameraStyles = runCamera('https://reader.example/js/camera-video-streaming.js?unused=1&v=' + revision + '&asset_retry=1');
check(cameraStyles.length === 1 && cameraStyles[0] === './css/camera-video-streaming.css?v=' + revision,
    'Camera child stylesheet inherits only the entry-script revision');

const rssScripts = runRss('https://reader.example/js/rss-management.js?unused=1&v=' + revision + '&asset_retry=1');
check(rssScripts.join('\n') === './js/rss-rules.js?v=' + revision + '\n./js/rss-rules-integration.js?v=' + revision,
    'RSS child scripts inherit only the entry-script revision and keep their order');

const noRevisionStyles = runCamera('https://reader.example/js/camera-video-streaming.js?unused=1');
check(noRevisionStyles[0] === './css/camera-video-streaming.css',
    'Camera child stylesheet remains usable when the entry revision is absent');

const invalidRevisionScripts = runRss('https://reader.example/js/rss-management.js?v=bad%2Fvalue&unused=1');
check(invalidRevisionScripts.join('\n') === './js/rss-rules.js\n./js/rss-rules-integration.js',
    'unsupported revision characters are rejected instead of copied into child URLs');

// A differential install can preserve both the release revision and file timestamps.
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'rss-standby-assets-'));
try {
    const assets = ['voice-standby.js', 'voice-wake-worker.js', 'voice-wake-worklet.js'];
    const dir = path.join(fixture, 'public/js');
    fs.mkdirSync(dir, {recursive: true});
    fs.mkdirSync(path.join(fixture, 'app'));
    fs.copyFileSync(path.join(root, 'app/asset.php'), path.join(fixture, 'app/asset.php'));
    const urls = () => JSON.parse(execFileSync('php', ['-r',
        "const APP_ASSET_REVISION='fixture'; require 'app/asset.php'; " +
        "echo json_encode(array_map('app_asset_url', ['js/voice-standby.js','js/voice-assistant.js','js/openai-widget.js','js/voice-registration.js','css/voice-registration.css']));"
    ], {cwd: fixture, encoding: 'utf8'}));
    const write = (name, value) => {
        const file = path.join(dir, name);
        fs.writeFileSync(file, value);
        fs.utimesSync(file, 1000000000, 1000000000);
    };
    for (const name of assets) write(name, 'A');
    const [entry, voice, gpt] = urls();
    check(entry.startsWith('./js/voice-standby.js?v=fixture&skynet=') && urls()[0] === entry,
        'Standby has a stable scoped key alongside the release revision');
    check(voice === './js/voice-assistant.js?v=fixture' && gpt === './js/openai-widget.js?v=fixture',
        'Ordinary voice and GPT script URLs are unchanged');
    for (const name of assets) {
        write(name, 'B');
        check(urls()[0] !== entry, name + ' alone invalidates the standby chain');
        write(name, 'A');
    }
    for (const name of ['voice-registration.js','voice-registration-worker.js']) write(name,'A');
    fs.mkdirSync(path.join(fixture,'public/css'));
    write('../css/voice-registration.css','A');
    const registration = urls()[3], style = urls()[4];
    for (const name of ['voice-registration.js','voice-registration-worker.js',...assets.slice(1)]) {
        write(name,'B');
        check(urls()[3] !== registration && (assets.includes(name) || urls()[0] === entry),
            name + ' invalidates the appropriate registration assets');
        write(name,'A');
    }
    write('../css/voice-registration.css','B');
    check(urls()[4] !== style && urls()[3] === registration && urls()[0] === entry,
        'Registration CSS is independently versioned');
    fs.unlinkSync(path.join(dir, 'voice-wake-worker.js'));
    check(urls()[0] !== entry, 'A partial installation cannot seed the completed cache key');
    write('voice-wake-worker.js', 'A');
    write('voice-assistant.js', 'C');
    check(urls()[0] === entry, 'Unrelated edits do not invalidate standby assets');
} finally {
    fs.rmSync(fixture, {recursive: true, force: true});
}

process.stdout.write('RESULT: PASS ' + passed + ' / FAIL ' + failed + ' / SKIP 0\n');
process.exit(failed === 0 ? 0 : 1);
