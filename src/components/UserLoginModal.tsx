import React, { useEffect, useState } from 'react';
import { useERP } from '../context/ERPContext';
import { LogIn, ShieldCheck, X, AlertCircle, CheckCircle2 } from 'lucide-react';

interface UserLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const UserLoginModal: React.FC<UserLoginModalProps> = ({ isOpen, onClose }) => {
  const { currentUser, login, claimInitialAdmin, logout } = useERP();
  const [mode, setMode] = useState<'login' | 'setup'>('login');
  const [setupRequired, setSetupRequired] = useState(false);

  const [name, setName] = useState('Master Admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetch('/api/auth/setup-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const needs = Boolean(data.requiresSetup);
        setSetupRequired(needs);
        if (needs && !currentUser) {
          setMode('setup');
          setEmail('admin@savoure.co.za');
        } else {
          setMode('login');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, currentUser]);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      const user = await login(email, password);
      setSuccessMsg(`Welcome, ${user.name}!`);
      setTimeout(() => {
        setEmail('');
        setPassword('');
        setError(null);
        setSuccessMsg(null);
        onClose();
      }, 500);
    } catch (err: any) {
      const msg = err?.message || 'Login failed. Please verify your username and password.';
      setError(msg);
      if (msg.toLowerCase().includes('first-time setup')) {
        setSetupRequired(true);
        setMode('setup');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (password.trim().length < 8) {
      setError('Please choose a strong password of at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const user = await claimInitialAdmin(name, email || 'admin@savoure.co.za', password);
      setSetupRequired(false);
      setSuccessMsg(`Admin account secured and signed in as ${user.name}!`);
      setTimeout(() => {
        setPassword('');
        setConfirmPassword('');
        setError(null);
        setSuccessMsg(null);
        onClose();
      }, 600);
    } catch (err: any) {
      setError(err?.message || 'Unable to complete initial admin setup.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#E8DDD5] rounded-2xl p-6 sm:p-7 shadow-2xl relative text-[#2B150A]">
        {currentUser && (
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-[#7A685D] hover:text-[#2B150A] hover:bg-[#FAF5F0] transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        {/* Brand Header */}
        <div className="flex items-center gap-3.5 mb-5">
          <div className="w-12 h-12 rounded-xl bg-[#391E0F] border border-[#CC8468]/50 shadow-sm flex items-center justify-center text-[#E0A282] font-serif font-black text-2xl shrink-0">
            S
          </div>
          <div>
            <h2 className="text-lg font-serif font-bold text-[#2B150A] tracking-wide flex items-center gap-2">
              <span>Savouré ERP</span>
              <span className="text-[10px] font-sans font-semibold uppercase px-1.5 py-0.5 rounded bg-stone-100 text-[#391E0F] border border-stone-200">
                {mode === 'setup' ? 'First-Time Setup' : 'Secure Sign-In'}
              </span>
            </h2>
            <p className="text-xs text-stone-500">
              {mode === 'setup'
                ? 'Choose your private Master Admin password to lock this workspace.'
                : currentUser
                  ? `Currently signed in as ${currentUser.name}`
                  : 'Sign in with your enterprise credentials to access your business'}
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 mb-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 mb-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
            <span>{successMsg}</span>
          </div>
        )}

        {mode === 'setup' && setupRequired ? (
          <form onSubmit={handleInitialSetup} className="space-y-3.5">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
              No hardcoded password is stored in the app. Set your private Master Admin password
              below (hashed on the server) — or set <code className="font-mono font-bold">ADMIN_PASSCODE</code> in
              Settings &rarr; Secrets.
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#391E0F] mb-1">Admin Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-stone-50 border border-stone-200 rounded-xl text-[#2B150A] focus:outline-none focus:border-[#CC8468] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#391E0F] mb-1">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@savoure.co.za"
                className="w-full px-3.5 py-2.5 text-xs bg-stone-50 border border-stone-200 rounded-xl text-[#2B150A] focus:outline-none focus:border-[#CC8468] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#391E0F] mb-1">
                New Admin Password (min. 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Choose a strong password"
                className="w-full px-3.5 py-2.5 text-xs bg-stone-50 border border-stone-200 rounded-xl text-[#2B150A] focus:outline-none focus:border-[#CC8468] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#391E0F] mb-1">
                Confirm Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full px-3.5 py-2.5 text-xs bg-stone-50 border border-stone-200 rounded-xl text-[#2B150A] focus:outline-none focus:border-[#CC8468] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#391E0F] hover:bg-[#2B150A] text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#E0A282]" />
              <span>{loading ? 'Securing Admin Account...' : 'Claim & Set Admin Password'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className="w-full text-[11px] text-[#7A685D] hover:text-[#2B150A] underline cursor-pointer"
            >
              Sign in with an existing staff or merchant account instead
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#391E0F] mb-1">
                Username or Email
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter username or email"
                  className="w-full px-3.5 py-2.5 text-xs bg-stone-50 border border-stone-200 rounded-xl text-[#2B150A] placeholder-stone-400 focus:outline-none focus:border-[#CC8468] focus:bg-white shadow-2xs"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-[#391E0F]">Password</label>
              </div>
              <div className="relative">
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-3.5 py-2.5 text-xs bg-stone-50 border border-stone-200 rounded-xl text-[#2B150A] placeholder-stone-400 focus:outline-none focus:border-[#CC8468] focus:bg-white shadow-2xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#391E0F] hover:bg-[#2B150A] text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-[#E0A282]" />
              <span>{loading ? 'Authenticating...' : 'Sign In'}</span>
            </button>

            {setupRequired && (
              <button
                type="button"
                onClick={() => {
                  setMode('setup');
                  setError(null);
                }}
                className="w-full text-[11px] font-semibold text-[#b86643] hover:text-[#2B150A] underline cursor-pointer"
              >
                Need to set your Master Admin password? Run First-Time Setup
              </button>
            )}
          </form>
        )}

        {currentUser && (
          <div className="mt-4 pt-3 border-t border-stone-200 flex items-center justify-between">
            <span className="text-[11px] text-[#7A685D]">Signed in on this device</span>
            <button
              type="button"
              onClick={() => {
                logout();
                setError(null);
                setSuccessMsg('You have been signed out.');
              }}
              className="text-[11px] text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
            >
              Sign Out of this Device
            </button>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-[#E8DDD5] text-[11px] text-[#7A685D] text-center leading-relaxed">
          <span>Enterprise credentials verified server-side with salted cryptographic hashes.</span>
          <div className="mt-0.5 text-[10px] text-[#A8988D]">
            Only signed-in Super Admins can manage and create users.
          </div>
        </div>
      </div>
    </div>
  );
};
