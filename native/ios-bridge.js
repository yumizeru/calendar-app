'use strict';
/* iOS アプリ（Capacitor）専用。Web 版のファイルは変更しない。 */
(function () {
  const HOSTED = 'https://yumizeru.github.io/calendar-app/';
  window.HIBILOG_NATIVE_IOS = true;
  window.HIBILOG_HOSTED_URL = HOSTED;

  // バックアップの <a download> は WKWebView では保存されないので、共有シートに渡す
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && this.href && this.href.startsWith('blob:')) {
      const filename = this.download || 'hibilog-backup.json';
      const href = this.href;
      fetch(href)
        .then(r => r.blob())
        .then(async blob => {
          const file = new File([blob], filename, { type: blob.type || 'application/json' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: filename });
            return;
          }
          if (navigator.share) {
            const text = await blob.text();
            await navigator.share({ text, title: filename });
            return;
          }
          origClick.call(this);
        })
        .catch(() => origClick.call(this));
      return;
    }
    return origClick.call(this);
  };
})();
