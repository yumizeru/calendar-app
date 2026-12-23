'use strict';
/* =====================================================================
 * クラウド同期（Supabase）
 *  - メールアドレスとパスワードでログイン
 *  - 端末のデータとクラウドのデータを合わせて、両方を同じ状態にする
 *  - リマインダーの予定時刻をクラウドに登録する（通知はサーバーから送る）
 * ===================================================================== */
const Cloud = (() => {
  // 公開用の設定（publishable キーはアプリに埋め込む前提のキー）
  const SUPABASE_URL = 'https://qfhtjrubmjuvabcmpzjn.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_zc86u4BRcsmfWfaKZGRsNw_cod3V7Xp';
  const LAST_SYNC_KEY = 'hibilog:lastSync';

  const $ = s => document.querySelector(s);
  let client = null;
  let session = null;
  let syncing = false;
  let again = false;
  let timer = null;

  if (window.supabase && window.supabase.createClient) {
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'hibilog-auth' },
    });
  }

  /* ---------- 画面 ---------- */
  function fmtTime(ts) {
    if (!ts) return 'まだ同期していません';
    const d = new Date(ts);
    const p = n => String(n).padStart(2, '0');
    return `最終同期：${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function setStatus(msg, isError) {
    const el = $('#syncStatus');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('error', !!isError);
  }
  function renderAccount() {
    const out = $('#cloudOut'), inn = $('#cloudIn');
    if (!client) {
      out.hidden = false; inn.hidden = true;
      $('#cloudUnavailable').hidden = false;
      $('#loginForm').hidden = true;
      return;
    }
    $('#cloudUnavailable').hidden = true;
    if (session) {
      out.hidden = true; inn.hidden = false;
      $('#accountEmail').textContent = session.user.email || '';
      let last = 0;
      try { last = Number(localStorage.getItem(LAST_SYNC_KEY)) || 0; } catch {}
      setStatus(fmtTime(last));
    } else {
      out.hidden = false; inn.hidden = true;
      $('#loginForm').hidden = false;
    }
    document.body.classList.toggle('signed-in', !!session);
    const sum = $('#sumCloud');
    if (sum) sum.textContent = session ? `${session.user.email || ''} でログイン中` : 'ログインしていません（タップしてログイン）';
    document.dispatchEvent(new CustomEvent('hibilog:auth'));
  }

  /* ---------- ログイン ---------- */
  async function signUp(email, password) {
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) throw error;
    // 「Confirm email」がオンのままだと session が返らない
    if (!data.session) throw new Error('needs-confirmation');
    session = data.session;
  }
  async function signIn(email, password) {
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    session = data.session;
  }
  async function signOut() {
    // この端末への通知も止める（ログアウト後に他人の予定が届かないように）
    // Push は push.js の const なので window からは見えない。typeof で確かめる
    if (typeof Push !== 'undefined') await Push.disable().catch(() => {});
    const uid = session && session.user && session.user.id;
    await client.auth.signOut().catch(() => {});
    session = null;
    clearSyncKeys(uid);
  }

  function clearSyncKeys(uid) {
    try { localStorage.removeItem(LAST_SYNC_KEY); } catch {}
    try { localStorage.removeItem('hibilog-auth'); } catch {}
    try { if (uid) localStorage.removeItem('hibilog:shared:' + uid); } catch {}
  }

  function deleteError(status, body) {
    const code = body && (body.error || body.message || body.msg);
    if (status === 404 || status === 501 || /not found|requested function was not found/i.test(String(code || ''))) {
      return 'アカウント削除のサーバー機能がまだ公開されていません。削除は完了していません。しばらくしてからもう一度お試しください。';
    }
    if (status === 401 || status === 403) return 'ログインの有効期限が切れました。もう一度ログインしてから削除してください。';
    if (/fetch|network|failed to fetch/i.test(String(code || ''))) {
      return 'アカウント削除のサーバーに接続できませんでした。機能がまだ公開されていないか、ネットにつながっていない可能性があります。削除は完了していません。';
    }
    return 'アカウントを削除できませんでした。削除は完了していません。' + (code ? '（' + code + '）' : '');
  }

  async function deleteAccount() {
    if (!client || !session) throw new Error('ログインしていません');
    const token = session.access_token;
    const uid = session.user.id;
    let res;
    try {
      res = await fetch(SUPABASE_URL + '/functions/v1/delete-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
          apikey: SUPABASE_KEY,
        },
        body: '{}',
      });
    } catch (err) {
      throw new Error(deleteError(0, { error: err && err.message }));
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) throw new Error(deleteError(res.status, body));

    if (typeof Push !== 'undefined') await Push.disable().catch(() => {});
    if (window.LocalNotify) await LocalNotify.disable().catch(() => {});
    await client.auth.signOut().catch(() => {});
    session = null;
    try { localStorage.removeItem(LAST_SYNC_KEY); } catch {}
    try { localStorage.removeItem('hibilog-auth'); } catch {}
    try { localStorage.removeItem('hibilog:shared:' + uid); } catch {}
  }

  function friendlyError(err) {
    const m = String((err && (err.message || err.error_description)) || err || '');
    if (m === 'needs-confirmation' || /email not confirmed/i.test(m)) return 'メール確認が必要な設定になっています（Supabaseの「Confirm email」をオフにしてください）。';
    if (/invalid login credentials/i.test(m)) return 'メールアドレスかパスワードが違います。';
    if (/already registered|already exists/i.test(m)) return 'このメールアドレスは登録済みです。「ログイン」を押してください。';
    if (/password/i.test(m) && /(least|short|weak|characters)/i.test(m)) return 'パスワードが短すぎるか簡単すぎます。8文字以上で、英字と数字を混ぜてください。';
    if (/invalid.*email|email.*invalid/i.test(m)) return 'メールアドレスの形式が正しくありません。';
    if (/rate limit|too many|security purposes/i.test(m)) return '試行回数が多すぎます。しばらく待ってからもう一度お試しください。';
    if (/fetch|network|failed/i.test(m)) return 'ネットにつながっていないようです。';
    return 'エラー：' + m;
  }

  /* ---------- パスワードの再設定 ----------
   * 1. 「パスワードを忘れたとき」→ 登録メールに再設定用のリンクを送る
   * 2. リンクを開くと、URLの # のあとにログイン用の情報（type=recovery）が付いてくる
   * 3. それでログインした状態にして、新しいパスワードを決める画面を出す
   * （iPhoneではリンクがSafariで開くので、決めたあとホーム画面のアプリでログインし直す） */
  const APP_URL = new URL('./', location.href).href;
  let recovering = false;

  async function sendReset() {
    let email = $('#loginEmail').value.trim();
    if (!email) email = (prompt('登録したメールアドレスを入れてください') || '').trim();
    if (!email) return;
    if (!confirm(`${email} に、パスワードを決め直すためのメールを送ります。よろしいですか？`)) return;
    const btn = $('#forgotPw');
    btn.disabled = true;
    try {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: APP_URL });
      if (error) throw error;
      alert(`${email} にメールを送りました。

メールの中のリンクを開くと、新しいパスワードを決める画面が出ます。

届かないときは迷惑メールのフォルダも見てください。リンクは1時間だけ使えます。`);
    } catch (err) {
      App.toast(friendlyError(err));
    } finally {
      btn.disabled = false;
    }
  }

  // URL に再設定リンクの情報が付いていれば読み取る（あとで URL からは消す）
  async function readRecoveryLink() {
    const h = location.hash.replace(/^#/, '');
    if (!/access_token=|error_code=/.test(h)) return;
    const q = new URLSearchParams(h);
    history.replaceState(null, '', location.pathname + location.search);
    if (q.get('error_code')) {
      alert(/expired/.test(q.get('error_code') + q.get('error_description'))
        ? 'このリンクは有効期限が切れているか、すでに使われています。\nもう一度「パスワードを忘れたとき」からメールを送ってください。'
        : 'リンクを開けませんでした。もう一度「パスワードを忘れたとき」からメールを送ってください。');
      return;
    }
    if (q.get('type') !== 'recovery') return;
    const { data, error } = await client.auth.setSession({
      access_token: q.get('access_token'), refresh_token: q.get('refresh_token'),
    });
    if (error) { alert('リンクを開けませんでした。もう一度メールを送ってください。'); return; }
    session = data.session;
    recovering = true;
  }

  function openPwDialog(fromLink) {
    $('#pwFor').textContent = session ? `${session.user.email || ''} のパスワード` : '';
    $('#pwNote').textContent = fromLink
      ? 'ホーム画面のアプリを使っている人は、保存したあとアプリを開いて、このパスワードで「ログイン」してください。'
      : 'ほかの端末はそのまま使えます。次にログインするときから新しいパスワードを使ってください。';
    $('#pwNew').value = ''; $('#pwNew2').value = '';
    $('#pwDialog').showModal();
  }

  async function savePassword(e) {
    e.preventDefault();
    const a = $('#pwNew').value, b = $('#pwNew2').value;
    if (a !== b) { App.toast('2つのパスワードが同じではありません'); return; }
    const btn = e.submitter;
    if (btn) btn.disabled = true;
    try {
      const { error } = await client.auth.updateUser({ password: a });
      if (error) throw error;
      $('#pwDialog').close();
      App.toast('新しいパスワードにしました');
    } catch (err) {
      const m = String(err && err.message || '');
      App.toast(/different from the old/i.test(m) ? '前と同じパスワードです。ちがうものにしてください。' : friendlyError(err));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---------- リマインダー ---------- */
  function buildReminders(d) {
    const now = Date.now();
    const limit = now + 60 * 24 * 3600 * 1000; // 60日先まで
    const from = Core.ymd(new Date(now - 86400000));
    const to = Core.ymd(new Date(limit + 86400000));
    const items = [];
    // 繰り返しの予定も1回ずつに展開してから通知時刻を計算する（共有カレンダーの予定も含める）
    const allEv = typeof Shared !== 'undefined' ? d.events.concat(Shared.events()) : d.events;
    for (const o of Core.expand(allEv, from, to)) {
      const e = o.ev;
      if (e.remind == null || e.remind === '' || o.start < from) continue;
      const [y, m, day] = o.start.split('-').map(Number);
      const [hh, mm] = (e.time || '09:00').split(':').map(Number);
      const base = new Date(y, m - 1, day, hh, mm).getTime();
      const fire = base - Number(e.remind) * 60000;
      if (fire < now - 60000 || fire > limit) continue;
      const when = e.time ? (e.endTime ? `${e.time}–${e.endTime}` : e.time) : '終日';
      const lead = Number(e.remind) === 0 ? '' : Number(e.remind) === 1440 ? '明日 ' : `${e.remind >= 60 ? e.remind / 60 + '時間' : e.remind + '分'}後 `;
      items.push({
        event_id: o.key,
        fire_at: new Date(fire).toISOString(),
        title: e.title,
        body: `${lead}${when}${e.memo ? '・' + e.memo.slice(0, 60) : ''}`,
      });
    }
    // 習慣：14日先まで毎日の通知を登録。「もう達成していたら送らない」はサーバー側で確認する
    const today = Core.ymd(new Date(now));
    for (const h of d.habits || []) {
      if (h.deleted || !h.remindAt) continue;
      const [hh, mm] = h.remindAt.split(':').map(Number);
      for (let i = 0; i < 14; i++) {
        const s = Core.addDaysStr(today, i);
        if (!Core.isDue(h, s)) continue;
        if (Core.doneOn(h, d.marks, s)) continue;
        const [y, m, day] = s.split('-').map(Number);
        const fire = new Date(y, m - 1, day, hh, mm).getTime();
        if (fire < now - 60000) continue;
        let body = 'まだ記録がありません';
        if (Core.isNumeric(h)) body = `今日の目標 ${Core.fmtNum(h.target.value)}${h.target.unit || ''}`;
        if (Core.freqOf(h).type === 'weekly') body = `今週 ${Core.weekCount(h, d.marks, s)}/${Core.weekNeed(h)}回`;
        items.push({ event_id: `habit:${h.id}@${s}`, fire_at: new Date(fire).toISOString(), title: `習慣：${h.name}`, body });
      }
    }
    items.sort((a, b) => a.fire_at.localeCompare(b.fire_at));
    return items.slice(0, 500);
  }

  /* ---------- 同期 ---------- */
  async function sync() {
    if (!client || !session) return;
    if (!navigator.onLine) { setStatus('オフラインです（つながったら自動で同期します）'); return; }
    if (syncing) { again = true; return; }
    syncing = true;
    setStatus('同期中…');
    try {
      const userId = session.user.id;
      const { data: row, error: e1 } = await client
        .from('user_data').select('data').eq('user_id', userId).maybeSingle();
      if (e1) throw e1;

      const merged = App.mergeData(App.data, row ? row.data : null);
      App.replaceData(merged);

      const { error: e2 } = await client
        .from('user_data')
        .upsert({ user_id: userId, data: merged, updated_at: new Date().toISOString() });
      if (e2) throw e2;

      const { error: e3 } = await client.rpc('replace_reminders', { p_items: buildReminders(merged) });
      if (e3) throw e3;

      const now = Date.now();
      try { localStorage.setItem(LAST_SYNC_KEY, String(now)); } catch {}
      setStatus(fmtTime(now));
      if (typeof Shared !== 'undefined') Shared.refresh();
    } catch (err) {
      console.warn('sync failed', err);
      if (err && /JWT|session|401|403/i.test(String(err.message || err.code || ''))) {
        setStatus('ログインの有効期限が切れました。もう一度ログインしてください。', true);
      } else {
        setStatus('同期できませんでした：' + friendlyError(err), true);
      }
    } finally {
      syncing = false;
      if (again) { again = false; schedule(300); }
    }
  }
  function schedule(ms = 1500) {
    if (!session) return;
    clearTimeout(timer);
    timer = setTimeout(sync, ms);
  }

  /* ---------- 起動 ---------- */
  async function init() {
    renderAccount();
    if (!client) return;

    await readRecoveryLink().catch(err => console.warn('recovery link', err));
    if (!recovering) {
      const { data } = await client.auth.getSession();
      session = data.session;
    }
    renderAccount();
    if (recovering) openPwDialog(true);
    client.auth.onAuthStateChange((_event, s) => {
      const was = !!session;
      session = s;
      renderAccount();
      if (!was && s) schedule(100);
    });

    App.onChange(() => schedule());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(200); });
    window.addEventListener('online', () => schedule(200));
    if (session) schedule(100);

    $('#loginForm').addEventListener('submit', async e => {
      e.preventDefault();
      const mode = (e.submitter && e.submitter.dataset.mode) || 'login';
      const email = $('#loginEmail').value.trim();
      const password = $('#loginPassword').value;
      if (!email || !password) return;
      if (mode === 'signup' && !confirm(`${email} で新しく登録します。パスワードはメモしましたか？`)) return;
      const btns = document.querySelectorAll('#loginForm button');
      btns.forEach(b => { b.disabled = true; });
      try {
        if (mode === 'signup') await signUp(email, password);
        else await signIn(email, password);
        $('#loginPassword').value = '';
        renderAccount();
        App.toast(mode === 'signup' ? '登録しました。同期を始めます。' : 'ログインしました。同期を始めます。');
        schedule(100);
      } catch (err) {
        App.toast(friendlyError(err));
      } finally {
        btns.forEach(b => { b.disabled = false; });
      }
    });
    $('#syncNow').addEventListener('click', () => sync());
    $('#forgotPw').addEventListener('click', sendReset);
    $('#changePw').addEventListener('click', () => openPwDialog(false));
    $('#pwForm').addEventListener('submit', savePassword);
    $('#pwCancel').addEventListener('click', () => $('#pwDialog').close());
    $('#logoutBtn').addEventListener('click', async () => {
      if (!confirm('ログアウトしますか？（この端末のデータは残ります）')) return;
      await signOut();
      renderAccount();
      App.toast('ログアウトしました');
    });
    const delDlg = $('#deleteAccountDialog');
    $('#deleteAccountBtn').addEventListener('click', () => {
      $('#deleteAccountCheck').checked = false;
      $('#deleteAccountConfirm').disabled = true;
      delDlg.showModal();
    });
    $('#deleteAccountCheck').addEventListener('change', e => {
      $('#deleteAccountConfirm').disabled = !e.target.checked;
    });
    $('#deleteAccountCancel').addEventListener('click', () => delDlg.close());
    $('#deleteAccountForm').addEventListener('submit', async e => {
      e.preventDefault();
      if (!$('#deleteAccountCheck').checked) return;
      const btn = $('#deleteAccountConfirm');
      btn.disabled = true;
      try {
        await deleteAccount();
        delDlg.close();
        renderAccount();
        App.toast('アカウントを削除しました。この端末の予定などのデータは残っています。');
      } catch (err) {
        App.toast(String((err && err.message) || err));
      } finally {
        btn.disabled = !$('#deleteAccountCheck').checked;
      }
    });
  }

  init();
  return {
    get client() { return client; },
    get session() { return session; },
    sync, schedule, buildReminders, deleteAccount,
  };
})();
