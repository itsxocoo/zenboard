import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerUser } from './api/tasks.api';
import { AuthShell, Field, inputCls, primaryBtn } from './Login';

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890',
  'qwerty', 'qwerty123', 'abc12345', 'iloveyou', 'admin', 'admin123', 'welcome',
  'letmein', 'monkey', 'dragon', 'football', 'baseball', '123123123', '111111',
]);

const validatePassword = (pwd, username, email) => {
  if (pwd.length < 8) return 'Password must be at least 8 characters.';
  if (COMMON_PASSWORDS.has(pwd.toLowerCase())) return 'This password is too common.';
  if (username && pwd.toLowerCase().includes(username.toLowerCase())) return 'Password is too similar to your username.';
  if (email && pwd.toLowerCase().includes(email.split('@')[0].toLowerCase())) return 'Password is too similar to your email.';
  if (!/\d/.test(pwd) && !/[^a-zA-Z0-9]/.test(pwd)) return 'Add at least one number or symbol.';
  return null;
};

const Register = () => {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);

  const localPasswordHint = password ? validatePassword(password, username, email) : null;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    if (password !== confirm) {
      setFieldErrors({ confirm: ['Passwords do not match.'] });
      return;
    }
    const pwdError = validatePassword(password, username, email);
    if (pwdError) {
      setFieldErrors({ password: [pwdError] });
      return;
    }

        setIsLoading(true);
    try {
      const res = await registerUser({ username, email, password });
      if (res.data?.access) {
        localStorage.setItem('access', res.data.access);
        localStorage.setItem('refresh', res.data.refresh);
        window.location.href = '/';
      } else {
        window.location.href = '/login';
      }
    } catch (err) {
      if (err.fields) {
        setFieldErrors(err.fields);
        if (err.fields.non_field_errors || err.fields.detail) {
          setError(err.fields.non_field_errors?.[0] || err.fields.detail);
        }
      } else {
        setError(err.message || 'Could not create the account.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const renderFieldError = (key) => {
    const errs = fieldErrors[key];
    if (!errs) return null;
    const list = Array.isArray(errs) ? errs : [errs];
    return (
      <p className="text-xs text-red-300 mt-1.5">
        {list.join(' ')}
      </p>
    );
  };

  return (
    <AuthShell>
      <h1 className="text-3xl font-black italic tracking-tight text-amber-100 text-center mb-2">ZenBoard</h1>
      <p className="text-center text-sm text-stone-400 mb-7">Create your account</p>

      {error && (
        <div className="bg-red-900/60 border border-red-500/30 text-red-100 text-sm px-4 py-2.5 rounded-xl mb-5">
          {error}
        </div>
      )}

      <form onSubmit={submit} className="space-y-4">
        <Field label="Username">
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoFocus
            className={inputCls}
          />
          {renderFieldError('username')}
        </Field>

        <Field label="Email">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className={inputCls}
          />
          {renderFieldError('email')}
        </Field>

        <Field label="Password">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className={inputCls}
          />
          {!fieldErrors.password && localPasswordHint && (
            <p className="text-xs text-amber-300/80 mt-1.5">{localPasswordHint}</p>
          )}
          {renderFieldError('password')}
        </Field>

        <Field label="Confirm password">
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            className={inputCls}
          />
          {confirm && password !== confirm && !fieldErrors.confirm && (
            <p className="text-xs text-red-300 mt-1.5">Passwords do not match.</p>
          )}
          {renderFieldError('confirm')}
        </Field>

        <button type="submit" disabled={isLoading} className={primaryBtn}>
          {isLoading ? 'Creating...' : 'Create account'}
        </button>
      </form>

      <p className="text-center text-sm text-stone-400 mt-6">
        Already have an account?{' '}
        <Link to="/login" className="text-amber-300 hover:text-amber-200 font-semibold">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
};

export default Register;