import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { gsap } from 'gsap';
import { Bell, Check, CreditCard, KeyRound, Languages, LogOut, ShieldCheck, Sparkles, UserRound, X } from 'lucide-react';
import { clearAuthSession, getApiKey, getCurrentUser, setApiKey } from '../services/api';

const Settings = () => {
  const [key, setKey] = useState(getApiKey());
  const [saved, setSaved] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const rootRef = useRef(null);
  const navigate = useNavigate();
  const user = getCurrentUser();

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.settings-animate', { y: 24, opacity: 0, duration: 0.7, stagger: 0.08, ease: 'power3.out' });
    }, rootRef);
    return () => ctx.revert();
  }, []);

  const save = () => {
    setApiKey(key.trim());
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };
  const logout = () => {
    clearAuthSession();
    navigate('/login');
  };

  return (
    <main className="page workspace-page settings-page" ref={rootRef}>
      <section className="settings-hero settings-animate">
        <div>
          <span className="pill"><Sparkles size={14} /> Account center</span>
          <h1>Account settings</h1>
          <p>Manage your session, API access, workspace preferences, and security controls.</p>
        </div>
      </section>

      <section className="settings-grid settings-animate">
        <article className="glass-card profile-card settings-profile-card">
          <div className="profile-avatar settings-avatar">{initials(user?.name || user?.email)}</div>
          <div className="settings-profile-copy">
            <span><UserRound size={15} /> Signed in as</span>
            <h2>{user?.name || 'Lumina User'}</h2>
            <p>{user?.email || 'No email session found'}</p>
            <div className="settings-chip-row">
              <span className="pill">{user?.is_verified ? 'Verified account' : 'Email not verified'}</span>
              <span className="pill subtle-pill">Local workspace</span>
            </div>
          </div>
        </article>

        <article className="glass-card session-card">
          <div>
            <h2><LogOut size={20} /> Session</h2>
            <p className="muted">Sign out on this browser. Your uploaded workspace files stay in the backend.</p>
          </div>
          {!confirmLogout ? (
            <button className="btn logout-btn" type="button" onClick={() => setConfirmLogout(true)}>
              <LogOut size={17} /> Logout
            </button>
          ) : (
            <div className="logout-confirm">
              <strong>Logout now?</strong>
              <div>
                <button className="btn danger" type="button" onClick={logout}><Check size={17} /> Yes</button>
                <button className="btn ghost" type="button" onClick={() => setConfirmLogout(false)}><X size={17} /> Cancel</button>
              </div>
            </div>
          )}
        </article>

        <article className="glass-card billing-card">
          <h2><CreditCard size={20} /> Billing & Plan</h2>
          <span className="pill">Local workspace</span>
          <strong>Free</strong>
          <p className="muted">No billing is connected in this assignment build.</p>
        </article>
        <article className="glass-card">
          <h2><KeyRound size={20} /> API Intelligence</h2>
          <p className="muted">Set this only if the backend `API_KEYS` setting is enabled.</p>
          <div className="api-key-row">
            <input value={key} onChange={(event) => setKey(event.target.value)} placeholder="Paste X-API-Key for frontend requests" />
            <button className="btn primary" onClick={save} type="button">{saved ? <><Check size={17} /> Saved</> : 'Save key'}</button>
          </div>
        </article>
        <article className="glass-card">
          <h2><ShieldCheck size={20} /> Security health</h2>
          <ul className="clean-list">
            <li>JWT login is active for this browser session</li>
            <li>API-key protected endpoints are supported</li>
            <li>Rate limiting and Redis cache are enabled when configured</li>
          </ul>
        </article>
        <article className="glass-card shortcut-grid settings-shortcuts">
          <span><Bell size={20} /> Alerts</span>
          <span><Languages size={20} /> Language</span>
          <span><ShieldCheck size={20} /> Integrations</span>
        </article>
      </section>
    </main>
  );
};

const initials = (value = '') => value
  .split(/[ @._-]+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0]?.toUpperCase())
  .join('') || 'U';

export default Settings;
