'use client';
import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * ログイン。genba-kanri と同じ Supabase プロジェクト・同じログイン方法に合わせている。
 * カレンダー連携のスコープはこちらでは要らないので付けない。
 */
export default function LoginPage({ supabase }: { supabase: SupabaseClient }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleGoogle = async () => {
    setLoading(true);
    setError('');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
    }
  };

  const handleEmail = async () => {
    if (!email.trim() || !password.trim()) {
      setError('メールアドレスとパスワードを入力してください');
      return;
    }
    setLoading(true);
    setError('');
    setMessage('');
    if (mode === 'signup') {
      const { error } = await supabase.auth.signUp({ email, password });
      if (error) setError(error.message);
      else setMessage('確認メールを送りました。メールのリンクを開いてください。');
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError('メールアドレスまたはパスワードが違います');
    }
    setLoading(false);
  };

  return (
    <div className="login">
      <div className="loginbox">
        <h1>施工図補助</h1>
        <div className="sub">ログインしてください</div>

        <button className="tb gbtn" onClick={handleGoogle} disabled={loading}>
          <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.2l6.7-6.7C35.7 2.5 30.2 0 24 0 14.7 0 6.7 5.4 2.7 13.3l7.8 6C12.4 13 17.8 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 6.9-10 6.9-17z" />
            <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 019.5 24c0-1.6.3-3.2.8-4.7l-7.8-6A23.9 23.9 0 000 24c0 3.9.9 7.5 2.7 10.7l7.8-6z" />
            <path fill="#34A853" d="M24 48c6.2 0 11.4-2 15.2-5.5l-7.5-5.8c-2 1.4-4.6 2.2-7.7 2.2-6.2 0-11.6-4.2-13.5-9.9l-7.8 6C6.7 42.6 14.7 48 24 48z" />
          </svg>
          Googleでログイン
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '16px 0' }}>
          <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
          <span style={{ fontSize: 11, color: 'var(--ink-faint)' }}>または</span>
          <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
        </div>

        <input
          type="email" placeholder="メールアドレス" value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          type="password" placeholder="パスワード（6文字以上）" value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleEmail()}
        />
        {error ? <div className="err">{error}</div> : null}
        {message ? <div className="ok">{message}</div> : null}
        <button className="tb primary" onClick={handleEmail} disabled={loading}>
          {loading ? '処理中…' : mode === 'login' ? 'ログイン' : 'アカウント作成'}
        </button>
        <button
          className="tb"
          style={{ background: 'none', border: 'none', color: 'var(--accent)' }}
          onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); setMessage(''); }}
        >
          {mode === 'login' ? 'アカウントをお持ちでない方はこちら' : 'すでにアカウントをお持ちの方'}
        </button>
      </div>
    </div>
  );
}
