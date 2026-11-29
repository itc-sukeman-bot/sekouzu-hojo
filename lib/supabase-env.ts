/**
 * 環境変数の有無だけを見る、クライアント・サーバーどちらからも呼べる共通チェック。
 *
 * `lib/supabase.ts` は `'use client'` が付いたクライアント専用モジュールなので、
 * Route Handler（サーバー専用）からそこの関数を import して呼ぶと、
 * NextのRSC境界チェックで例外になる（2026-09-17 tester発見）。
 * `hasSupabaseConfig` はDOMにもクライアント専用APIにも依存しないので、
 * ここへ切り出して両方から使えるようにする。
 */
export function hasSupabaseConfig(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
