import React, { useEffect, useState } from 'react';
import { TwoFactorRequiredError, useERP } from '../context/ERPContext';
import {
  BiometricDeviceHint,
  getSavedBiometricHint,
  verifyDeviceBiometric,
} from '../utils/biometricAuth';
import {
  LogIn,
  X,
  Smartphone,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
  Fingerprint,
} from 'lucide-react';

interface UserLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGoToWebsite?: () => void;
  onSetupBiometricsAfterLogin?: () => void;
}

export const UserLoginModal: React.FC<UserLoginModalProps> = ({
  isOpen,
  onClose,
  onGoToWebsite,
  onSetupBiometricsAfterLogin,
}) => {
  const { currentUser, login, loginWithBiometric, logout } = useERP();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'credentials' | 'totp'>('credentials');
  const [authMethod, setAuthMethod] = useState<'password' | 'biometric'>('password');
  const [biometricHint, setBiometricHint] = useState<BiometricDeviceHint | null>(null);
  const [biometricCredentialId, setBiometricCredentialId] = useState<string | null>(null);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [setupBiometricsAfterLogin, setSetupBiometricsAfterLogin] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [pendingAccountName, setPendingAccountName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setBiometricHint(getSavedBiometricHint());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isAdminSession = Boolean(currentUser && currentUser.role !== 'merchant');
  const isMerchantSession = Boolean(currentUser && currentUser.role === 'merchant');

  const resetFormState = () => {
    setEmail('');
    setPassword('');
    setStep('credentials');
    setAuthMethod('password');
    setBiometricCredentialId(null);
    setSetupBiometricsAfterLogin(false);
    setTotpCode('');
    setUseBackupCode(false);
    setPendingAccountName('');
    setError(null);
    setSuccessMsg(null);
    setBiometricHint(getSavedBiometricHint());
  };

  const handleBiometricLogin = async () => {
    if (!biometricHint) return;
    setError(null);
    setSuccessMsg(null);
    setBiometricLoading(true);

    let verifiedCredentialId: string | null = null;
    try {
      verifiedCredentialId = await verifyDeviceBiometric(biometricHint);
      const user = await loginWithBiometric(biometricHint.userId, verifiedCredentialId);
      setSuccessMsg(`Welcome, ${user.name}!`);
      setTimeout(() => {
        resetFormState();
        onClose();
      }, 450);
    } catch (err: any) {
      if (err instanceof TwoFactorRequiredError || err?.code === 'TOTP_REQUIRED') {
        setAuthMethod('biometric');
        setBiometricCredentialId(verifiedCredentialId);
        setStep('totp');
        setUseBackupCode(false);
        setTotpCode('');
        setPendingAccountName(err?.userPreview?.name || biometricHint.name);
        setError(null);
      } else {
        setBiometricHint(getSavedBiometricHint());
        setError(err?.message || 'Biometric sign-in failed. Please use your username and password.');
      }
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);

    const verificationPayload =
      step === 'totp'
        ? useBackupCode
          ? { backupCode: totpCode }
          : { totpCode: totpCode.replace(/\s+/g, '') }
        : {};

    try {
      const user =
        step === 'totp' && authMethod === 'biometric' && biometricHint && biometricCredentialId
          ? await loginWithBiometric(biometricHint.userId, biometricCredentialId, verificationPayload)
          : await login(email, password, {
              portal: 'admin',
              ...verificationPayload,
            });
      const shouldOpenBiometricSetup = setupBiometricsAfterLogin;
      setSuccessMsg(
        shouldOpenBiometricSetup
          ? `Welcome, ${user.name}! Opening Face ID / Fingerprint setup...`
          : `Welcome, ${user.name}!`
      );
      setTimeout(() => {
        resetFormState();
        onClose();
        if (shouldOpenBiometricSetup && onSetupBiometricsAfterLogin) {
          onSetupBiometricsAfterLogin();
        }
      }, 450);
    } catch (err: any) {
      if (err instanceof TwoFactorRequiredError || err?.code === 'TOTP_REQUIRED') {
        const wasAlreadyTotp = step === 'totp';
        setStep('totp');
        setPendingAccountName(err?.userPreview?.name || biometricHint?.name || email.trim());
        if (wasAlreadyTotp) {
          setError(err?.message || 'Invalid or expired authenticator code. Please try again.');
        } else {
          setError(null);
        }
      } else {
        setError(err?.message || 'Login failed. Please verify your username and password.');
      }
    } finally {
      setLoading(false);
    }
  };

  const isBusy = loading || biometricLoading;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#E8DDD5] rounded-2xl p-6 sm:p-7 shadow-2xl relative text-[#2B150A]">
        {isAdminSession && (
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
            {step === 'totp' ? <Smartphone className="w-6 h-6" /> : 'S'}
          </div>
          <div>
            <h2 className="text-lg font-serif font-bold text-[#2B150A] tracking-wide flex items-center gap-2">
              <span>{step === 'totp' ? '2-Step Verification' : 'Savouré Admin ERP'}</span>
              <span className="text-[10px] font-sans font-semibold uppercase px-1.5 py-0.5 rounded bg-stone-100 text-[#391E0F] border border-stone-200">
                {step === 'totp' ? 'Google Auth' : 'Staff Only'}
              </span>
            </h2>
            <p className="text-xs text-stone-500">
              {step === 'totp'
                ? `Verifying ${pendingAccountName || 'Admin account'}`
                : isAdminSession && currentUser
                  ? `Currently signed in as ${currentUser.name}`
                  : 'Sign in with biometrics or your Admin ERP credentials'}
            </p>
          </div>
        </div>

        {isMerchantSession && step === 'credentials' && (
          <div className="p-3 mb-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                You are signed in with a <strong>Merchant Portal</strong> account. Merchant logins cannot access the Admin ERP — sign in with an Admin account below or return to the Merchant Portal.
              </span>
            </div>
            {onGoToWebsite && (
              <button
                type="button"
                onClick={onGoToWebsite}
                className="w-full py-2 px-3 rounded-lg bg-[#391E0F] hover:bg-[#2B150A] text-white font-semibold text-xs transition-colors cursor-pointer"
              >
                Return to Merchant Portal &amp; Website
              </button>
            )}
          </div>
        )}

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

        {/* Saved Device Biometrics Quick Sign-In OR One-Click Setup Prompt */}
        {step === 'credentials' && biometricHint ? (
          <div className="mb-4 space-y-3">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleBiometricLogin}
              className="w-full py-3 px-4 rounded-xl bg-[#FAF5F0] hover:bg-[#F2E7DD] border border-[#CC8468]/60 text-[#2B150A] font-bold text-xs transition-colors flex items-center justify-center gap-2.5 shadow-2xs cursor-pointer disabled:opacity-60"
            >
              <Fingerprint className="w-5 h-5 text-[#9D4D32] shrink-0" />
              <div className="text-left">
                <div className="leading-tight">
                  {biometricLoading ? 'Checking Face ID / Fingerprint...' : 'Sign In with Face ID / Fingerprint'}
                </div>
                <div className="text-[10px] font-medium text-[#7A685D] leading-tight">
                  Continue as {biometricHint.name} · Google Auth still required if enabled
                </div>
              </div>
            </button>

            <div className="flex items-center gap-2.5 text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
              <div className="flex-1 h-px bg-[#E8DDD5]" />
              <span>or use password</span>
              <div className="flex-1 h-px bg-[#E8DDD5]" />
            </div>
          </div>
        ) : step === 'credentials' && onSetupBiometricsAfterLogin && !isMerchantSession ? (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setSetupBiometricsAfterLogin((prev) => !prev)}
              className={`w-full py-2.5 px-3.5 rounded-xl border text-left transition-colors flex items-center gap-2.5 cursor-pointer ${
                setupBiometricsAfterLogin
                  ? 'bg-[#FAF5F0] border-[#9D4D32] text-[#2B150A] ring-1 ring-[#9D4D32]/25'
                  : 'bg-stone-50 hover:bg-[#FAF5F0] border-[#E8DDD5] text-[#4A2E20]'
              }`}
            >
              <Fingerprint className="w-5 h-5 text-[#9D4D32] shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-bold leading-tight">
                  {setupBiometricsAfterLogin
                    ? 'Ready — sign in below to register this device'
                    : 'Set Up Face ID / Fingerprint / Windows Hello'}
                </div>
                <div className="text-[10px] text-[#7A685D] leading-tight mt-0.5">
                  {setupBiometricsAfterLogin
                    ? 'After login (and Google Auth), setup will open automatically'
                    : 'Tap here, then sign in once to link biometrics on this device'}
                </div>
              </div>
              {setupBiometricsAfterLogin && (
                <CheckCircle2 className="w-4 h-4 text-[#9D4D32] shrink-0" />
              )}
            </button>
          </div>
        ) : null}

        {/* Step 1: Username & Password | Step 2: Google Authenticator Code */}
        <form onSubmit={handleLogin} className="space-y-4">
          {step === 'credentials' ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#391E0F] mb-1">
                  Username
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    autoFocus={!biometricHint}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter admin username"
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
            </>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[#FAF5F0] border border-[#E8DDD5] text-xs text-[#4A2E20] leading-relaxed">
                {useBackupCode
                  ? 'Enter one of your unused 8-character recovery codes saved when you set up Google Authenticator.'
                  : authMethod === 'biometric'
                    ? 'Biometrics verified — now enter your 6-digit Google Authenticator code to finish signing in.'
                    : 'Open the Google Authenticator app on your phone and enter the current 6-digit verification code for your Admin ERP account.'}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#391E0F] mb-1">
                  {useBackupCode ? 'Recovery Code' : '6-Digit Verification Code'}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  inputMode={useBackupCode ? 'text' : 'numeric'}
                  autoComplete="one-time-code"
                  maxLength={useBackupCode ? 12 : 7}
                  value={totpCode}
                  onChange={(e) =>
                    setTotpCode(
                      useBackupCode ? e.target.value.toUpperCase() : e.target.value.replace(/[^\d\s]/g, '')
                    )
                  }
                  placeholder={useBackupCode ? 'XXXX-XXXX' : '000 000'}
                  className="w-full px-4 py-3 text-xl font-mono font-bold tracking-[0.28em] text-center bg-stone-50 border border-[#CC8468]/60 rounded-xl text-[#2B150A] placeholder-stone-400 focus:outline-none focus:border-[#391E0F] focus:bg-white shadow-2xs"
                />
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setStep('credentials');
                    setAuthMethod('password');
                    setBiometricCredentialId(null);
                    setTotpCode('');
                    setUseBackupCode(false);
                    setError(null);
                  }}
                  className="text-[#7A685D] hover:text-[#2B150A] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUseBackupCode((v) => !v);
                    setTotpCode('');
                    setError(null);
                  }}
                  className="text-[#9D4D32] hover:underline font-semibold cursor-pointer"
                >
                  {useBackupCode ? 'Use 6-digit app code' : 'Use recovery code'}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isBusy || (step === 'totp' && !useBackupCode && totpCode.replace(/\s+/g, '').length !== 6)}
            className="w-full py-2.5 px-4 rounded-xl bg-[#391E0F] hover:bg-[#2B150A] disabled:opacity-50 text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            {step === 'totp' ? (
              <ShieldCheck className="w-4 h-4 text-[#E0A282]" />
            ) : (
              <LogIn className="w-4 h-4 text-[#E0A282]" />
            )}
            <span>
              {loading
                ? step === 'totp'
                  ? 'Verifying code...'
                  : 'Authenticating...'
                : step === 'totp'
                  ? 'Verify & Sign In'
                  : 'Sign In to Admin ERP'}
            </span>
          </button>
        </form>

        {isAdminSession && step === 'credentials' && (
          <div className="mt-4 pt-3 border-t border-stone-200 flex items-center justify-between">
            <span className="text-[11px] text-[#7A685D]">Signed in on this device</span>
            <button
              type="button"
              onClick={() => {
                logout();
                resetFormState();
                setSuccessMsg('You have been signed out.');
              }}
              className="text-[11px] text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
            >
              Sign Out of this Device
            </button>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-[#E8DDD5] text-[11px] text-[#7A685D] text-center leading-relaxed space-y-1">
          <span>
            Admin sessions sign out on refresh, close, or inactivity. All business data stays safely saved in the cloud.
          </span>
          {onSetupBiometricsAfterLogin && isAdminSession && step === 'credentials' && (
            <div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSetupBiometricsAfterLogin();
                }}
                className="text-[11px] font-semibold text-[#9D4D32] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Fingerprint className="w-3.5 h-3.5" />
                <span>Manage Face ID / Fingerprint &amp; Google Auth</span>
              </button>
            </div>
          )}
          {onGoToWebsite && !isMerchantSession && (
            <div>
              <button
                type="button"
                onClick={onGoToWebsite}
                className="text-[11px] font-semibold text-[#9D4D32] hover:underline cursor-pointer"
              >
                Go to Public Website &amp; Merchant Portal →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
