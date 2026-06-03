import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { getMyProfile, updateMyProfile } from './api/tasks.api';

export default function SettingsModal({ open, onClose, onError }) {
  const [profile, setProfile] = useState(null);
  const [phone, setPhone] = useState('');
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phoneError, setPhoneError] = useState('');

  useEffect(() => {
    if (!open) return;
    setPhoneError('');
    setLoading(true);
    (async () => {
      try {
        const res = await getMyProfile();
        setProfile(res.data);
        setPhone(res.data.phone_number || '');
        setSmsEnabled(!!res.data.sms_notifications_enabled);
      } catch (err) {
        onError?.(err.message || 'Failed to load profile');
      } finally {
        setLoading(false);
      }
    })();
  }, [open]);

  if (!open) return null;

  const save = async () => {
    setPhoneError('');
    setBusy(true);
    try {
      const res = await updateMyProfile({ phone_number: phone.trim(), sms_notifications_enabled: smsEnabled });
      setProfile(res.data);
      onClose();
    } catch (err) {
      const fieldErr = err.fields?.phone_number;
      if (fieldErr) setPhoneError(Array.isArray(fieldErr) ? fieldErr.join(' ') : String(fieldErr));
      else onError?.(err.message || 'Failed to save settings');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-stone-900 border border-white/10 rounded-3xl p-5 w-full max-w-md shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-amber-100">Settings</h3>
          <button onClick={onClose} className="text-stone-400 hover:text-stone-200">✕</button>
        </div>

        {loading ? (
          <p className="text-sm text-stone-400">Loading...</p>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block text-xs uppercase tracking-wider text-stone-400 font-semibold mb-1">Username</label>
              <input type="text" value={profile?.username || ''} disabled className="w-full bg-black/40 text-stone-400 text-sm px-3 py-2 rounded-lg border border-white/10 opacity-70" />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-stone-400 font-semibold mb-1">Email</label>
              <input type="email" value={profile?.email || ''} disabled className="w-full bg-black/40 text-stone-400 text-sm px-3 py-2 rounded-lg border border-white/10 opacity-70" />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-stone-400 font-semibold mb-1">Phone number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+17754599230"
                className="w-full bg-black/40 text-stone-100 placeholder-stone-500 text-sm px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60"
              />
              <p className="text-[10px] text-stone-500 mt-1">E.164 format, e.g. +17754599230</p>
              {phoneError && <p className="text-xs text-red-300 mt-1">{phoneError}</p>}
            </div>
            <label className="flex items-center justify-between gap-3 bg-black/30 rounded-lg px-3 py-2 border border-white/10 cursor-pointer">
              <span className="text-sm text-stone-200">Enable SMS reminders</span>
              <input type="checkbox" checked={smsEnabled} onChange={(e) => setSmsEnabled(e.target.checked)} className="accent-amber-600 w-4 h-4 cursor-pointer" />
            </label>
            <div className="flex gap-2 pt-1">
              <button onClick={save} disabled={busy} className="flex-1 bg-amber-700 hover:bg-amber-600 disabled:opacity-50 text-stone-50 font-semibold text-sm py-2 rounded-lg">
                {busy ? 'Saving...' : 'Save'}
              </button>
              <button onClick={onClose} className="text-stone-400 hover:text-stone-200 text-sm px-3">Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
