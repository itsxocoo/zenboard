import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { loginUser } from './api/tasks.api';

const Login = () => {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

    const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const res = await loginUser({ username, password });
      localStorage.setItem('access', res.data.access);
      localStorage.setItem('refresh', res.data.refresh);
      window.location.href = '/';
    } catch (err) {
      setError(err.message || 'Invalid username or password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell>
      <h1 className="text-3xl font-black italic tracking-tight text-amber-100 text-center mb-8">ZenBoard</h1>
      {error && (
        <div className="bg-red-900/60 border border-red-500/30 text-red-100 text-sm px-4 py-2.5 rounded-xl mb-5">
          {error}
        </div>
      )}
      <form onSubmit={handleLogin} className="space-y-4">
        <Field label="Username">
          <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus className={inputCls} />
        </Field>
        <Field label="Password">
          <div className="relative">
            <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required className={`${inputCls} pr-14`} />
            <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200 text-xs" tabIndex={-1}>
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-xs text-amber-300 hover:text-amber-200">
            Forgot password?
          </Link>
        </div>
        <button type="submit" disabled={isLoading} className={primaryBtn}>
          {isLoading ? 'Signing in...' : 'Sign In'}
        </button>
      </form>
      <p className="text-center text-sm text-stone-400 mt-6">
        New here?{' '}
        <Link to="/register" className="text-amber-300 hover:text-amber-200 font-semibold">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
};

export const AuthShell = ({ children }) => (
  <div className="min-h-screen relative flex items-center justify-center bg-gradient-to-br from-amber-950 via-stone-900 to-emerald-950 p-6 overflow-hidden">
    <style>{`
      input:-webkit-autofill,
      input:-webkit-autofill:hover,
      input:-webkit-autofill:focus,
      input:-webkit-autofill:active,
      textarea:-webkit-autofill,
      select:-webkit-autofill {
        -webkit-box-shadow: 0 0 0 1000px rgba(0, 0, 0, 0.55) inset !important;
        -webkit-text-fill-color: #f5f5f4 !important;
        caret-color: #f5f5f4 !important;
        border: 1px solid rgba(255, 255, 255, 0.1) !important;
        transition: background-color 5000s ease-in-out 0s;
      }
    `}</style>
    <div
      className="absolute inset-0 opacity-[0.06] pointer-events-none mix-blend-overlay"
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
      }}
    />
    <div className="absolute -top-32 -left-32 w-96 h-96 bg-amber-700/30 rounded-full blur-3xl pointer-events-none" />
    <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-emerald-800/30 rounded-full blur-3xl pointer-events-none" />
    <div className="relative w-full max-w-md">
      <div className="bg-stone-900/80 backdrop-blur-xl rounded-3xl p-8 sm:p-10 border border-white/10 shadow-2xl">
        {children}
      </div>
    </div>
  </div>
);

export const Field = ({ label, children }) => (
  <div>
    <label className="block text-xs font-semibold text-stone-300 mb-1.5 uppercase tracking-wide">{label}</label>
    {children}
  </div>
);

export const inputCls =
  'w-full bg-black/40 text-stone-100 placeholder-stone-500 px-4 py-3 rounded-xl border border-white/10 focus:outline-none focus:border-amber-600/60 focus:bg-black/60 transition-all';

export const primaryBtn =
  'w-full bg-gradient-to-r from-amber-700 to-amber-600 hover:from-amber-600 hover:to-amber-500 disabled:opacity-60 disabled:cursor-not-allowed text-stone-50 font-bold py-3 rounded-xl shadow-lg transition-all active:scale-[0.98]';

export default Login;