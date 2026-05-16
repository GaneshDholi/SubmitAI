import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { gsap } from 'gsap';
import { Eye, EyeOff, Lock, Mail, Sparkles, UserRound } from 'lucide-react';
import { forgotPassword, googleLogin, loginUser, registerUser, resetPassword, verifyEmail } from '../services/api';

const GOOGLE_CLIENT_ID = process.env.REACT_APP_GOOGLE_CLIENT_ID || '';

const Login = () => {
  const rootRef = useRef(null);
  const googleButtonRef = useRef(null);
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', token: '' });
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.auth-card, .auth-art-content', { y: 28, opacity: 0, duration: 0.8, stagger: 0.12, ease: 'power3.out' });
      gsap.from('.auth-art img', { scale: 1.06, opacity: 0, duration: 1.2, ease: 'power3.out' });
    }, rootRef);
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;

    const renderGoogleButton = () => {
      if (!window.google?.accounts?.id || !googleButtonRef.current) return;

      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          setLoading(true);
          setMessage('');
          try {
            await googleLogin(response.credential);
            navigate('/dashboard');
          } catch (error) {
            setMessage(error.response?.data?.detail || 'Google login failed.');
          } finally {
            setLoading(false);
          }
        },
      });

      googleButtonRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: 'outline',
        size: 'large',
        width: googleButtonRef.current.offsetWidth || 360,
        text: 'continue_with',
        shape: 'rectangular',
      });
    };

    if (window.google?.accounts?.id) {
      renderGoogleButton();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = renderGoogleButton;
    document.body.appendChild(script);
  }, [navigate]);

  const update = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setMessage('');
    try {
      if (mode === 'login') {
        await loginUser({ email: form.email, password: form.password });
        navigate('/dashboard');
      } else if (mode === 'register') {
        await registerUser({ name: form.name, email: form.email, password: form.password });
        setMessage(`Account created. We sent a verification code to ${form.email}.`);
        setMode('verify');
      } else if (mode === 'forgot') {
        await forgotPassword(form.email);
        setMessage(`We sent a password reset code to ${form.email}.`);
        setMode('reset');
      } else if (mode === 'reset') {
        await resetPassword({ token: form.token, password: form.password });
        navigate('/dashboard');
      } else if (mode === 'verify') {
        await verifyEmail(form.token);
        navigate('/dashboard');
      }
    } catch (error) {
      setMessage(error.response?.data?.detail || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page" ref={rootRef}>
      <section className="auth-left">
        <div className="auth-logo">Lumina AI</div>
        <form className="auth-card" onSubmit={submit}>
          <h1>{titleFor(mode)}</h1>
          <p>{subtitleFor(mode)}</p>

          {(mode === 'login' || mode === 'register') && (
            <div className="auth-social-row">
              {GOOGLE_CLIENT_ID ? (
                <div className="google-button-host" ref={googleButtonRef} />
              ) : (
                <button type="button" onClick={() => setMessage('Google login needs REACT_APP_GOOGLE_CLIENT_ID in frontend/.env.')}>
                  <GoogleMark /> Continue with Google
                </button>
              )}
            </div>
          )}

          {(mode === 'login' || mode === 'register') && <div className="auth-divider">OR EMAIL</div>}

          {mode === 'register' && (
            <>
              <label><UserRound size={15} /> Full Name</label>
              <input value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="Alex Sterling" required />
            </>
          )}

          {(mode === 'login' || mode === 'register' || mode === 'forgot') && (
            <>
              <label><Mail size={15} /> Email Address</label>
              <input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} placeholder="name@company.com" required />
            </>
          )}

          {(mode === 'login' || mode === 'register' || mode === 'reset') && (
            <>
              <label><Lock size={15} /> Password</label>
              <div className="password-field">
                <input type={showPassword ? 'text' : 'password'} value={form.password} onChange={(event) => update('password', event.target.value)} placeholder="minimum 8 characters" required />
                <button
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </>
          )}

          {(mode === 'verify' || mode === 'reset') && (
            <>
              <label><Sparkles size={15} /> Verification code</label>
              <input value={form.token} onChange={(event) => update('token', event.target.value)} placeholder="Paste the code from your email" required />
            </>
          )}

          <button className="btn primary auth-submit" type="submit" disabled={loading}>
            {loading ? 'Working...' : buttonFor(mode)}
          </button>

          {message && <div className="auth-message">{message}</div>}

          <div className="auth-switcher">
            {mode !== 'login' && <button type="button" onClick={() => setMode('login')}>Back to login</button>}
            {mode === 'login' && <button type="button" onClick={() => setMode('forgot')}>Forgot password?</button>}
            {mode === 'login' && <span>Don't have an account? <button type="button" onClick={() => setMode('register')}>Create an account</button></span>}
            {mode === 'register' && <button type="button" onClick={() => setMode('verify')}>Already have a verification code?</button>}
          </div>
        </form>
        <div className="auth-footer-links">
          <a href="/#features">Privacy Policy</a>
          <a href="/#features">Terms of Service</a>
        </div>
      </section>

      <section className="auth-art">
        <img src="https://images.unsplash.com/photo-1635776062360-af423602aff3?auto=format&fit=crop&w=1200&q=90" alt="" />
        <div className="auth-art-content">
          <span className="pill"><Sparkles size={14} /> New interface v2.0</span>
          <h2>Design the future, effortlessly.</h2>
          <p>Lumina AI integrates seamlessly into your workflow, delivering document and media intelligence at every step.</p>
        </div>
      </section>
    </main>
  );
};

const titleFor = (mode) => ({
  login: 'Welcome back',
  register: 'Create account',
  forgot: 'Reset access',
  reset: 'Choose new password',
  verify: 'Verify your email',
}[mode]);

const subtitleFor = (mode) => ({
  login: 'Step into the future of intelligence.',
  register: 'Start your document intelligence workspace.',
  forgot: 'Enter your email to generate a reset token.',
  reset: 'Paste your reset token and set a new password.',
  verify: 'Paste the 6-digit code from your email to activate the account.',
}[mode]);

const buttonFor = (mode) => ({
  login: 'Sign in to Lumina',
  register: 'Create account',
  forgot: 'Generate reset token',
  reset: 'Reset password',
  verify: 'Verify account',
}[mode]);

const GoogleMark = () => (
  <svg width="15" height="15" viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.1-.2-1.6H9v3.1h4.8c-.2 1-.8 1.9-1.7 2.5v2h2.7c1.6-1.4 2.8-3.5 2.8-6z" />
    <path fill="#34A853" d="M9 18c2.4 0 4.4-.8 5.8-2.1l-2.7-2c-.8.5-1.8.9-3.1.9-2.3 0-4.2-1.5-4.9-3.6H1.3v2.1C2.7 16.1 5.6 18 9 18z" />
    <path fill="#FBBC05" d="M4.1 11.2c-.2-.5-.3-1.1-.3-1.7s.1-1.2.3-1.7V5.7H1.3C.5 7 .1 8.4.1 9.5s.4 2.5 1.2 3.8l2.8-2.1z" />
    <path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3l2.5-2.5C13.4.9 11.4 0 9 0 5.6 0 2.7 1.9 1.3 4.7l2.8 2.1C4.8 5.1 6.7 3.6 9 3.6z" />
  </svg>
);

export default Login;
