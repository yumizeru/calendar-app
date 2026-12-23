#!/usr/bin/env node
/* 既存の Web アプリを www/ にコピーし、iOS アプリ向けの最小限の調整だけ入れる。 */
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const www = join(root, 'www');
const hosted = 'https://yumizeru.github.io/calendar-app/';
const supabaseCdn = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.js';

const files = [
  'index.html',
  'style.css',
  'icons.js',
  'theme.js',
  'holidays.js',
  'core.js',
  'weather.js',
  'quickadd.js',
  'app.js',
  'sync.js',
  'shared.js',
  'feeds.js',
  'extras.js',
  'push.js',
  'widget.js',
  'tour.js',
  'help.js',
  'scriptable-widget.js',
  'manifest.webmanifest',
  'sw.js',
  'version.json',
  'LICENSE-lucide.txt',
];

rmSync(www, { recursive: true, force: true });
mkdirSync(www, { recursive: true });
mkdirSync(join(www, 'icons'), { recursive: true });
mkdirSync(join(www, 'vendor'), { recursive: true });

for (const f of files) cpSync(join(root, f), join(www, f));
cpSync(join(root, 'icons'), join(www, 'icons'), { recursive: true });
cpSync(join(root, 'native', 'ios-bridge.js'), join(www, 'ios-bridge.js'));

const vendorJs = join(www, 'vendor', 'supabase.js');
try {
  execFileSync('curl', ['-fsSL', supabaseCdn, '-o', vendorJs], { stdio: 'inherit' });
} catch {
  if (!existsSync(vendorJs)) {
    console.warn('supabase.js を取得できませんでした。CDN のままにします。');
  }
}

function patch(file, replacer) {
  const p = join(www, file);
  writeFileSync(p, replacer(readFileSync(p, 'utf8')));
}

patch('index.html', html => {
  let out = html.replace(
    '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.js"></script>',
    existsSync(vendorJs)
      ? '<script src="vendor/supabase.js"></script>'
      : '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.js"></script>'
  );
  out = out.replace('<script src="icons.js"></script>', '<script src="ios-bridge.js"></script>\n  <script src="icons.js"></script>');
  out = out.replace(
    '<p class="muted">iPhoneのSafariでこのページを開き、共有ボタン（□に↑）→「ホーム画面に追加」でアプリのように使えます。通知を受け取るにも必要です。</p>',
    '<p class="muted">これは iPhone 用のひびログアプリです。ホーム画面のアイコンから開けます。ウィジェットは、これまでどおり Scriptable を使います。</p>'
  );
  return out;
});

const appUrlRe = /const APP_URL = new URL\('\.\/', location\.href\)\.href;/g;
for (const f of ['sync.js', 'shared.js', 'widget.js']) {
  patch(f, src => src.replace(appUrlRe, `const APP_URL = '${hosted}';`));
}

patch('push.js', src => src
  .replace(
    "const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;",
    "const standalone = window.HIBILOG_NATIVE_IOS || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;"
  )
  .replace(
    "'通知を使うには、Safariの共有ボタン →「ホーム画面に追加」で追加したアプリから開いてください（iOS 16.4以降）。'",
    "'このiOSアプリでは、Webのプッシュ通知が使えないことがあります。その場合は、Safariでホーム画面に追加したひびログで通知をオンにしてください。'"
  )
);

console.log('www/ に Web アプリをコピーしました');
