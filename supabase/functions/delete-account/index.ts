// Cairn / ひびログ：ログイン中の本人アカウントを削除する Edge Function
//  - アプリの公開キーだけでは Auth ユーザーを消せないので、ここで service role を使う
//  - 呼び出しには本人のセッション JWT が必要。消せるのはその JWT のユーザーだけ
//  - user_data などは auth.users への ON DELETE CASCADE で一緒に消える
//
// 必要なもの: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY（Supabase が自動で用意する）
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'unauthorized' }, 401);

  try {
    const { data: { user }, error: userErr } = await db.auth.getUser(token);
    if (userErr || !user) return json({ error: 'unauthorized' }, 401);

    // 本人以外の ID は受け付けない（ボディで別人を指定されても無視する）
    const { error: delErr } = await db.auth.admin.deleteUser(user.id);
    if (delErr) {
      console.error('deleteUser', delErr);
      return json({ error: 'delete-failed' }, 500);
    }
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: 'delete-failed' }, 500);
  }
});
