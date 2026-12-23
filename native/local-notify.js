'use strict';
/* iOS アプリ（Capacitor）専用。端末内のローカル通知でリマインダーを出す。
 * Web / PWA では読み込まない。予定時刻の計算は Cloud.buildReminders を使う。 */
(function () {
  const FLAG = 'hibilog:nativeNotify';
  const MAX_PENDING = 64;
  const MORNING_ID_BASE = 900000;

  const plugin = () => {
    const cap = window.Capacitor;
    return cap && cap.Plugins && cap.Plugins.LocalNotifications ? cap.Plugins.LocalNotifications : null;
  };

  const enabled = () => {
    try { return localStorage.getItem(FLAG) === '1'; } catch { return false; }
  };
  const setEnabled = on => {
    try {
      if (on) localStorage.setItem(FLAG, '1');
      else localStorage.removeItem(FLAG);
    } catch {}
  };

  function hashId(s) {
    let h = 2166136261;
    const str = String(s);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % 800000 + 1;
  }

  async function permission() {
    const LN = plugin();
    if (!LN) return 'unavailable';
    const cur = await LN.checkPermissions();
    return cur && cur.display ? cur.display : 'prompt';
  }

  async function request() {
    const LN = plugin();
    if (!LN) throw new Error('unavailable');
    const cur = await LN.checkPermissions();
    if (cur.display === 'granted') return 'granted';
    const next = await LN.requestPermissions();
    return next && next.display ? next.display : 'denied';
  }

  function morningItems() {
    const m = (typeof App !== 'undefined' && App.data && App.data.morning) || {};
    if (!m.on) return [];
    const [hh, mm] = String(m.time || '07:00').split(':').map(Number);
    const now = Date.now();
    const today = Core.ymd(new Date(now));
    const items = [];
    for (let i = 0; i < 14; i++) {
      const s = Core.addDaysStr(today, i);
      const [y, mo, d] = s.split('-').map(Number);
      const fire = new Date(y, mo - 1, d, hh, mm).getTime();
      if (fire < now + 5000) continue;
      items.push({
        event_id: `morning:${s}`,
        fire_at: new Date(fire).toISOString(),
        title: '今日のまとめ',
        body: '今日の予定・天気・やること・習慣をアプリで確認できます。',
      });
    }
    return items;
  }

  async function cancelAll() {
    const LN = plugin();
    if (!LN) return;
    if (typeof LN.cancelAll === 'function') {
      await LN.cancelAll();
      return;
    }
    const pending = await LN.getPending();
    const list = (pending && pending.notifications) || [];
    if (list.length) await LN.cancel({ notifications: list.map(n => ({ id: n.id })) });
  }

  async function reschedule() {
    const LN = plugin();
    if (!LN) return;
    if (!enabled()) {
      await cancelAll();
      return;
    }
    const perm = await permission();
    if (perm !== 'granted') {
      await cancelAll();
      return;
    }
    const data = typeof App !== 'undefined' ? App.data : null;
    if (!data || typeof Cloud === 'undefined' || !Cloud.buildReminders) return;

    const reminders = Cloud.buildReminders(data).concat(morningItems());
    reminders.sort((a, b) => a.fire_at.localeCompare(b.fire_at));
    const soonest = reminders.slice(0, MAX_PENDING);
    await cancelAll();
    if (!soonest.length) return;

    const used = new Set();
    const notifications = soonest.map((item, i) => {
      let id = item.event_id && String(item.event_id).startsWith('morning:')
        ? MORNING_ID_BASE + i
        : hashId(item.event_id + '@' + item.fire_at);
      while (used.has(id)) id = (id % 800000) + 1;
      used.add(id);
      return {
        id,
        title: item.title || 'Cairn',
        body: item.body || '',
        schedule: { at: new Date(item.fire_at), allowWhileIdle: true },
        extra: { event_id: item.event_id },
      };
    });
    await LN.schedule({ notifications });
  }

  async function enable() {
    const state = await request();
    if (state !== 'granted') throw new Error(state === 'denied' ? 'denied' : 'unavailable');
    setEnabled(true);
    await reschedule();
  }

  async function disable() {
    setEnabled(false);
    await cancelAll();
  }

  async function test() {
    const LN = plugin();
    if (!LN) throw new Error('unavailable');
    const perm = await permission();
    if (perm !== 'granted') throw new Error('denied');
    await LN.schedule({
      notifications: [{
        id: 899999,
        title: 'Cairn',
        body: 'テスト通知です。リマインダーはこのように届きます。',
        schedule: { at: new Date(Date.now() + 3000), allowWhileIdle: true },
      }],
    });
  }

  let timer = null;
  function scheduleReschedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { reschedule().catch(err => console.warn('local notify', err)); }, ms || 400);
  }

  function wire() {
    if (!plugin()) return;
    if (typeof App !== 'undefined' && App.onChange) App.onChange(() => scheduleReschedule(600));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleReschedule(300); });
    document.addEventListener('hibilog:auth', () => scheduleReschedule(300));
    const AppPlugin = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.App;
    if (AppPlugin && AppPlugin.addListener) {
      AppPlugin.addListener('appStateChange', state => {
        if (state && state.isActive) scheduleReschedule(300);
      });
    }
    scheduleReschedule(800);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();

  window.LocalNotify = {
    get available() { return !!plugin(); },
    get enabled() { return enabled(); },
    permission, enable, disable, reschedule, test, cancelAll,
  };
})();
