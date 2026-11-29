'use client';
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hasSupabaseConfig } from './supabase-env';

/**
 * ブラウザ用の Supabase クライアント。genba-kanri と同じ作り方に合わせている
 * （同じログインを使うので、作法を揃えておかないと片方だけ挙動が変わる）。
 *
 * 環境変数が無いときは null を返す。画面側で「設定がまだ」の案内を出すため、
 * ここで throw しない — 真っ白な画面になって原因が分からなくなるより良い。
 */
let client: SupabaseClient | null = null;

export { hasSupabaseConfig };

export function createClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  if (!hasSupabaseConfig()) return null;
  if (!client) {
    client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return client;
}
