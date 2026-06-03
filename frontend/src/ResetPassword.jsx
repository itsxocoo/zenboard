import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { requestPasswordReset, confirmPasswordReset } from './api/tasks.api';
import { AuthShell, Field, inputCls, primaryBtn } from './Login';

export const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(err.message || 'Could not send reset email.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell>
      <h1 className="text-3xl font-black italic tracking-tight text-amber-100 text-center mb-2">ZenBoard</h1>
      <p className="text-center text-sm text-stone-400 mb-7">Recover your account</p>
      {sent ? (
        <div className="text-center space-y-4">
          <div className="bg-emerald-900/40 border border-emerald-500/30 text-emerald-100 text-sm px-4 py-3 rounded-xl">
            If an account exists for <span className="font-semibold">{email}</span>, a reset link is on its way.
          </div>
          <Link to="/login" className="inline-block text-amber-300 hover:text-amber-200 font-semibold text-sm">
            Back to sign in
          </Link>
        </div>
      ) : (
        <>
          {error && (
            <div className="bg-red-900/60 border border-red-500/30 text-red-100 text-sm px-4 py-2.5 rounded-xl mb-5">
              {error}
            </div>
          )}
          <form onSubmit={submit} className="space-y-4">
            <Field label="Email">
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus className={inputCls} />
            </Field>
            <button type="submit" disabled={isLoading} className={primaryBtn}>
              {isLoading ? 'Sending...' : 'Send reset link'}
            </button>
          </form>
          <p className="text-center text-sm text-stone-400 mt-6">
            Remembered it?{' '}
            <Link to="/login" className="text-amber-300 hover:text-amber-200 font-semibold">
              Sign in
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  );
};

const ResetPassword = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!token) {
      setError('Missing or invalid reset token.');
      return;
    }
    setIsLoading(true);
    try {
      await confirmPasswordReset({ token, password });
      setDone(true);
      setTimeout(() => navigate('/login'), 1800);
    } catch (err) {
      setError(err.message || 'Could not reset the password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell>
      <h1 className="text-3xl font-black italic tracking-tight text-amber-100 text-center mb-2">ZenBoard</h1>
      <p className="text-center text-sm text-stone-400 mb-7">Choose a new password</p>
      {done ? (
        <div className="bg-emerald-900/40 border border-emerald-500/30 text-emerald-100 text-sm px-4 py-3 rounded-xl text-center">
          Password updated. Redirecting to sign in...
        </div>
      ) : (
        <>
          {error && (
            <div className="bg-red-900/60 border border-red-500/30 text-red-100 text-sm px-4 py-2.5 rounded-xl mb-5">
              {error}
            </div>
          )}
          <form onSubmit={submit} className="space-y-4">
            <Field label="New password">
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus className={inputCls} />
            </Field>
            <Field label="Confirm password">
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required className={inputCls} />
            </Field>
            <button type="submit" disabled={isLoading} className={primaryBtn}>
              {isLoading ? 'Updating...' : 'Update password'}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
};

export default ResetPassword;