import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  ShieldAlert,
  Smartphone,
  Copy,
  Check,
  Download,
  RefreshCw,
  KeyRound,
  Lock,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Fingerprint,
  Trash2,
  Laptop,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import {
  isPlatformBiometricAvailable,
  registerDeviceBiometric,
} from '../utils/biometricAuth';
import {
  TotpSetupPayload,
  getSecondsRemainingInTotpWindow,
  requestTotpSetup,
  verifyBackupRecoveryCode,
  verifyTotpToken,
} from '../utils/totpClient';

export const AdminTotpSetupPanel: React.FC = () => {
  const {
    currentUser,
    users,
    company,
    enableUserTotp,
    disableUserTotp,
    registerUserBiometric,
    removeUserBiometric,
  } = useERP();

  const [setupData, setSetupData] = useState<TotpSetupPayload | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [generating, setGenerating] = useState(false);

  const [confirmCode, setConfirmCode] = useState('');
  const [activating, setActivating] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackup, setCopiedBackup] = useState(false);
  const [justActivatedCodes, setJustActivatedCodes] = useState<string[] | null>(null);

  const [secondsLeft, setSecondsLeft] = useState<number>(getSecondsRemainingInTotpWindow());

  // Self-disable verification
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [disableUseBackup, setDisableUseBackup] = useState(false);
  const [disableBusy, setDisableBusy] = useState(false);
  const [disableError, setDisableError] = useState<string | null>(null);

  // Super Admin reset confirmation for other staff accounts
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetBusyId, setResetBusyId] = useState<string | null>(null);

  // Device Biometrics (Face ID / Touch ID / Fingerprint / Windows Hello)
  const [bioSupport, setBioSupport] = useState<{ checked: boolean; supported: boolean; reason?: string }>({
    checked: false,
    supported: false,
  });
  const [bioBusy, setBioBusy] = useState(false);
  const [bioRemovingId, setBioRemovingId] = useState<string | null>(null);
  const [bioError, setBioError] = useState<string | null>(null);
  const [bioSuccess, setBioSuccess] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft(getSecondsRemainingInTotpWindow());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    isPlatformBiometricAvailable().then((res) => {
      if (active) setBioSupport({ checked: true, supported: res.supported, reason: res.reason });
    });
    return () => {
      active = false;
    };
  }, []);

  const currentCloudUser = useMemo(() => {
    if (!currentUser) return null;
    return users.find((u) => u.id === currentUser.id) || currentUser;
  }, [users, currentUser]);

  const isSelfEnabled = Boolean(currentCloudUser?.totpEnabled && currentCloudUser?.totpSecret);
  const selfBackupRemaining = Array.isArray(currentCloudUser?.totpBackupCodeHashes)
    ? currentCloudUser!.totpBackupCodeHashes!.length
    : 0;

  const isSuperAdmin = currentUser?.role === 'super_admin';
  const canManageUsers = isSuperAdmin || Boolean(currentUser?.permissions?.manageUsers);

  const adminUsers = useMemo(
    () => (users || []).filter((u) => u.role !== 'merchant'),
    [users]
  );

  const issuerLabel = useMemo(() => {
    const raw = (company?.tradingName || company?.companyName || 'Savoure Admin ERP').trim();
    return `${raw.split(' ')[0]} ERP`;
  }, [company?.tradingName, company?.companyName]);

  const startSetup = async () => {
    if (!currentUser) return;
    setGenerating(true);
    setSetupError(null);
    setStatusBanner(null);
    setJustActivatedCodes(null);
    setConfirmCode('');
    setShowDisableForm(false);

    try {
      const payload = await requestTotpSetup(
        currentUser.email || currentUser.username || currentUser.name,
        issuerLabel
      );
      const dataUrl = await QRCode.toDataURL(payload.otpauthUri, {
        width: 240,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#1E0F07',
          light: '#FFFFFF',
        },
      });
      setSetupData(payload);
      setQrDataUrl(dataUrl);
    } catch (err: any) {
      setSetupError(err?.message || 'Could not generate a QR code. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCancelSetup = () => {
    setSetupData(null);
    setQrDataUrl('');
    setConfirmCode('');
    setSetupError(null);
  };

  const handleCopyText = async (value: string, type: 'secret' | 'backup') => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (type === 'secret') {
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2500);
    } else {
      setCopiedBackup(true);
      window.setTimeout(() => setCopiedBackup(false), 2500);
    }
  };

  const handleDownloadBackupCodes = (codes: string[]) => {
    const account = currentUser?.email || currentUser?.username || 'admin';
    const content = [
      `${issuerLabel} — Google Authenticator Recovery Codes`,
      `Account: ${account}`,
      `Generated: ${new Date().toISOString().split('T')[0]}`,
      '',
      'Each recovery code works ONCE if you ever lose access to your phone.',
      'Store this file somewhere private and offline.',
      '',
      ...codes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\r\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Savoure-Admin-2FA-Recovery-Codes-${new Date().toISOString().split('T')[0]}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !setupData) return;

    const cleanCode = confirmCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setSetupError('Please enter the 6-digit code shown in Google Authenticator.');
      return;
    }

    setActivating(true);
    setSetupError(null);

    try {
      const valid = await verifyTotpToken(setupData.secret, cleanCode);
      if (!valid) {
        setSetupError(
          'That 6-digit code did not match. Wait for the next code in Google Authenticator and double-check your phone clock is set to Automatic.'
        );
        return;
      }

      await enableUserTotp(currentUser.id, setupData.secret, setupData.backupCodeHashes);
      setJustActivatedCodes(setupData.backupCodes);
      setSetupData(null);
      setQrDataUrl('');
      setConfirmCode('');
      setStatusBanner(
        'Google Authenticator is now active on your Admin ERP login. Save your recovery codes below before leaving this page.'
      );
    } catch (err: any) {
      setSetupError(err?.message || 'Failed to activate Google Authenticator.');
    } finally {
      setActivating(false);
    }
  };

  const handleSelfDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCloudUser || !currentCloudUser.totpSecret) return;

    setDisableBusy(true);
    setDisableError(null);

    try {
      let ok = false;
      if (disableUseBackup) {
        const res = await verifyBackupRecoveryCode(
          disableCode,
          currentCloudUser.totpBackupCodeHashes || []
        );
        ok = res.valid;
      } else {
        ok = await verifyTotpToken(currentCloudUser.totpSecret, disableCode);
      }

      if (!ok) {
        setDisableError(
          disableUseBackup
            ? 'Invalid recovery code. Please try again.'
            : 'Invalid or expired 6-digit authenticator code.'
        );
        return;
      }

      await disableUserTotp(currentCloudUser.id);
      setShowDisableForm(false);
      setDisableCode('');
      setDisableUseBackup(false);
      setJustActivatedCodes(null);
      setStatusBanner('Google Authenticator 2-Step Verification has been turned off for your account.');
    } catch (err: any) {
      setDisableError(err?.message || 'Could not turn off 2-Step Verification.');
    } finally {
      setDisableBusy(false);
    }
  };

  const handleAdminResetOtherUser = async (targetUserId: string, targetName: string) => {
    setResetBusyId(targetUserId);
    setSetupError(null);
    try {
      await disableUserTotp(targetUserId);
      setResetTargetId(null);
      setStatusBanner(`Google Authenticator 2FA has been reset for ${targetName}.`);
    } catch (err: any) {
      setSetupError(err?.message || 'Could not reset 2FA for this account.');
    } finally {
      setResetBusyId(null);
    }
  };

  const handleEnableBiometric = async () => {
    if (!currentCloudUser) return;
    setBioBusy(true);
    setBioError(null);
    setBioSuccess(null);

    try {
      const existingIds = (currentCloudUser.biometricCredentials || []).map((c) => c.id);
      const record = await registerDeviceBiometric({
        userId: currentCloudUser.id,
        userName: currentCloudUser.name,
        userEmail: currentCloudUser.email || currentCloudUser.username || currentCloudUser.name,
        rpName: `${issuerLabel} Admin`,
        existingCredentialIds: existingIds,
      });
      await registerUserBiometric(currentCloudUser.id, record);
      setBioSuccess(
        `${record.label} is now enabled for quick sign-in. Google Authenticator verification is still required whenever 2FA is active.`
      );
    } catch (err: any) {
      setBioError(err?.message || 'Could not enable biometrics on this device.');
    } finally {
      setBioBusy(false);
    }
  };

  const handleRemoveBiometric = async (credentialId: string, label: string) => {
    if (!currentCloudUser) return;
    setBioRemovingId(credentialId);
    setBioError(null);
    setBioSuccess(null);

    try {
      await removeUserBiometric(currentCloudUser.id, credentialId);
      setBioSuccess(`Removed ${label} from biometric sign-in.`);
    } catch (err: any) {
      setBioError(err?.message || 'Could not remove this biometric device.');
    } finally {
      setBioRemovingId(null);
    }
  };

  if (!currentUser) return null;

  const myBiometricDevices = currentCloudUser?.biometricCredentials || [];

  return (
    <div className="space-y-6">
      {statusBanner && (
        <div className="p-4 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-100 text-xs flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{statusBanner}</span>
        </div>
      )}

      {setupError && (
        <div className="p-4 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-100 text-xs flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{setupError}</span>
        </div>
      )}

      {/* Your Admin Account 2FA Status Card */}
      <div className="bg-[#171311] border border-[#2C211B] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border ${
                isSelfEnabled
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-400'
                  : 'bg-[#221B17] border-[#C98A5B]/40 text-[#DE9E74]'
              }`}
            >
              {isSelfEnabled ? (
                <ShieldCheck className="w-6 h-6" />
              ) : (
                <Smartphone className="w-6 h-6" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-lg font-bold text-white">
                  Google Authenticator — Admin Login Protection
                </h2>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                    isSelfEnabled
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  }`}
                >
                  {isSelfEnabled ? 'Active' : 'Not Set Up'}
                </span>
              </div>
              <p className="text-xs text-[#A69385] mt-1 max-w-2xl leading-relaxed">
                Signed in as <strong className="text-white">{currentUser.name}</strong> ({currentUser.email}).
                {isSelfEnabled
                  ? ` Every Admin ERP sign-in now requires a 6-digit code from Google Authenticator. Recovery codes remaining: ${selfBackupRemaining}.`
                  : ' Add a 6-digit rotating code from the Google Authenticator app to protect your Admin ERP sign-in across every phone and laptop.'}
              </p>
              {isSelfEnabled && currentCloudUser?.totpEnrolledAt && (
                <p className="text-[11px] text-[#8A776B] mt-1">
                  Enabled on {new Date(currentCloudUser.totpEnrolledAt).toLocaleDateString('en-ZA', { day: '2-digit', month: 'long', year: 'numeric' })}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!setupData && !isSelfEnabled && (
              <button
                type="button"
                disabled={generating}
                onClick={startSetup}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Smartphone className="w-4 h-4" />
                <span>{generating ? 'Preparing QR Code...' : 'Set Up Google Authenticator'}</span>
              </button>
            )}

            {!setupData && isSelfEnabled && (
              <>
                <button
                  type="button"
                  disabled={generating}
                  onClick={startSetup}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#221B17] hover:bg-[#2C211B] border border-[#3A2D25] text-[#DE9E74] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Replace Phone / New QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDisableForm((v) => !v);
                    setDisableError(null);
                    setDisableCode('');
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/40 text-rose-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Turn Off 2FA</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* One-time Recovery Codes shown immediately after activation */}
        {justActivatedCodes && justActivatedCodes.length > 0 && (
          <div className="p-5 rounded-xl bg-[#120F0D] border border-emerald-500/40 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-emerald-300 flex items-center gap-2">
                  <KeyRound className="w-4 h-4" />
                  <span>Save Your 8 One-Time Recovery Codes Now</span>
                </h3>
                <p className="text-xs text-[#A69385] mt-0.5">
                  If you ever lose your phone, any single code below unlocks your Admin ERP sign-in once. These codes are only shown now.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyText(justActivatedCodes.join('\n'), 'backup')}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#221B17] hover:bg-[#2C211B] border border-[#3A2D25] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedBackup ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#DE9E74]" />
                  )}
                  <span>{copiedBackup ? 'Copied' : 'Copy All'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadBackupCodes(justActivatedCodes)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .txt</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {justActivatedCodes.map((code) => (
                <div
                  key={code}
                  className="px-3 py-2 rounded-lg bg-[#1C1613] border border-[#2C211B] font-mono text-sm font-bold text-white text-center tracking-wider select-all"
                >
                  {code}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Turn Off 2FA Verification Form */}
        {showDisableForm && isSelfEnabled && !setupData && (
          <form
            onSubmit={handleSelfDisable}
            className="p-5 rounded-xl bg-rose-950/25 border border-rose-500/35 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rose-200 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5" />
                <span>Confirm to Turn Off Google Authenticator</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDisableUseBackup((v) => !v);
                  setDisableCode('');
                  setDisableError(null);
                }}
                className="text-[11px] font-semibold text-[#DE9E74] hover:underline cursor-pointer"
              >
                {disableUseBackup ? 'Use 6-digit app code instead' : 'Use a recovery code instead'}
              </button>
            </div>

            {disableError && (
              <p className="text-xs text-rose-300 font-medium">{disableError}</p>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                inputMode={disableUseBackup ? 'text' : 'numeric'}
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                placeholder={disableUseBackup ? 'XXXX-XXXX' : '6-digit code'}
                className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#120F0D] border border-rose-500/40 text-white font-mono text-sm tracking-widest focus:outline-hidden focus:border-[#C98A5B]"
              />
              <button
                type="submit"
                disabled={disableBusy || !disableCode.trim()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {disableBusy ? 'Checking...' : 'Confirm & Turn Off'}
              </button>
              <button
                type="button"
                onClick={() => setShowDisableForm(false)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#221B17] text-[#C5B7AC] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Active Setup Wizard */}
        {setupData && qrDataUrl && (
          <div className="pt-5 border-t border-[#2C211B] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Step 1: QR Code */}
            <div className="lg:col-span-5 bg-[#120F0D] border border-[#2C211B] rounded-2xl p-5 flex flex-col items-center text-center space-y-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#DE9E74]">
                Step 1 · Scan QR Code
              </div>
              <div className="bg-white p-3 rounded-2xl shadow-lg">
                <img
                  src={qrDataUrl}
                  alt="Google Authenticator setup QR code"
                  className="w-52 h-52 object-contain"
                />
              </div>
              <p className="text-[11px] text-[#A69385] leading-relaxed">
                Open <strong className="text-white">Google Authenticator</strong> on your phone, tap <strong className="text-white">+</strong>, and choose <strong className="text-white">Scan a QR code</strong>.
              </p>

              {/* Manual key fallback for single-phone setup */}
              <div className="w-full pt-3 border-t border-[#2C211B] space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8A776B]">
                  Can&apos;t scan? Enter setup key manually:
                </div>
                <div className="flex items-center gap-2 bg-[#1A1512] border border-[#2C211B] rounded-xl px-3 py-2">
                  <code className="flex-1 text-xs font-mono font-bold text-[#DE9E74] tracking-wider break-all select-all">
                    {setupData.formattedSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyText(setupData.secret, 'secret')}
                    className="p-1.5 rounded-lg bg-[#221B17] hover:bg-[#2C211B] text-white cursor-pointer shrink-0"
                    title="Copy setup key"
                  >
                    {copiedSecret ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#DE9E74]" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Step 2: Verify 6-digit Code */}
            <form
              onSubmit={handleActivate}
              className="lg:col-span-7 bg-[#120F0D] border border-[#2C211B] rounded-2xl p-5 sm:p-6 space-y-5"
            >
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#DE9E74]">
                  Step 2 · Verify &amp; Activate
                </div>
                <h3 className="font-serif text-lg font-bold text-white mt-1">
                  Enter the 6-digit code shown in Google Authenticator
                </h3>
                <p className="text-xs text-[#A69385] mt-1 leading-relaxed">
                  Type the current code for <strong className="text-white">{issuerLabel}</strong> ({currentUser.email || currentUser.username}). Once verified, Google Authenticator will be required every time you sign in to the Admin ERP.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#DE9E74]">
                  6-Digit Authenticator Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  required
                  value={confirmCode}
                  onChange={(e) => setConfirmCode(e.target.value.replace(/[^\d\s]/g, ''))}
                  placeholder="000 000"
                  className="w-full min-h-[52px] px-4 py-3 rounded-xl bg-[#1A1512] border border-[#C98A5B]/50 text-white font-mono text-2xl font-bold tracking-[0.35em] text-center focus:outline-hidden focus:border-[#DE9E74]"
                />
                <div className="flex items-center justify-between text-[11px] text-[#8A776B]">
                  <span>Codes refresh automatically every 30 seconds</span>
                  <span className="font-mono text-[#DE9E74] tabular-nums">
                    {secondsLeft}s remaining
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={activating || confirmCode.replace(/\s+/g, '').length !== 6}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{activating ? 'Verifying...' : 'Verify & Activate 2FA'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelSetup}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#221B17] hover:bg-[#2C211B] border border-[#3A2D25] text-[#C5B7AC] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#1A1512] border border-[#2C211B] text-[11px] text-[#A69385] leading-relaxed space-y-1">
                <p>
                  <strong className="text-white">Works with:</strong> Google Authenticator, Microsoft Authenticator, Authy, and Apple Passwords.
                </p>
                <p>
                  <strong className="text-white">Note:</strong> QR codes are generated privately inside your browser so your setup key is never sent to any external QR service.
                </p>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Face ID / Fingerprint / Device Biometrics Card */}
      <div
        id="admin-biometrics-setup"
        className="scroll-mt-24 bg-[#171311] border border-[#2C211B] rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border ${
                myBiometricDevices.length > 0
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-400'
                  : 'bg-[#221B17] border-[#C98A5B]/40 text-[#DE9E74]'
              }`}
            >
              <Fingerprint className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-lg font-bold text-white">
                  Face ID, Touch ID &amp; Device Biometrics
                </h2>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                    myBiometricDevices.length > 0
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      : 'bg-[#221B17] text-[#C5B7AC] border-[#3A2D25]'
                  }`}
                >
                  {myBiometricDevices.length > 0
                    ? `${myBiometricDevices.length} Device${myBiometricDevices.length === 1 ? '' : 's'}`
                    : 'Optional'}
                </span>
              </div>
              <p className="text-xs text-[#A69385] mt-1 max-w-2xl leading-relaxed">
                Replace typing your password on this phone or laptop with Face ID, Touch ID, Fingerprint, or Windows Hello. Admin sessions still sign out on refresh or inactivity, and signing in with biometrics <strong className="text-white">still requires your 6-digit Google Authenticator code</strong> whenever 2FA is active.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={bioBusy || (bioSupport.checked && !bioSupport.supported)}
            onClick={handleEnableBiometric}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Fingerprint className="w-4 h-4" />
            <span>
              {bioBusy ? 'Registering Device...' : 'Enable Face ID / Fingerprint on This Device'}
            </span>
          </button>
        </div>

        {bioSuccess && (
          <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-100 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{bioSuccess}</span>
          </div>
        )}

        {bioError && (
          <div className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-100 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{bioError}</span>
          </div>
        )}

        {bioSupport.checked && !bioSupport.supported && (
          <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/35 text-amber-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              {bioSupport.reason || 'Biometrics are unavailable in this browser frame.'}{' '}
              Open this app directly in its own browser tab or installed phone app to register Face ID / Fingerprint.
            </span>
          </div>
        )}

        {myBiometricDevices.length > 0 && (
          <div className="pt-4 border-t border-[#2C211B] space-y-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#8A776B]">
              Registered Devices ({myBiometricDevices.length})
            </div>
            <div className="space-y-2">
              {myBiometricDevices.map((dev) => (
                <div
                  key={dev.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#120F0D] border border-[#2C211B]"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-[#221B17] border border-[#3A2D25] flex items-center justify-center text-[#DE9E74] shrink-0">
                      <Laptop className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">{dev.label}</div>
                      <div className="text-[11px] text-[#8A776B] mt-0.5">
                        Added{' '}
                        {new Date(dev.createdAt).toLocaleDateString('en-ZA', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                        {dev.lastUsedAt && (
                          <>
                            {' · '}Last used{' '}
                            {new Date(dev.lastUsedAt).toLocaleDateString('en-ZA', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={bioRemovingId === dev.id}
                    onClick={() => handleRemoveBiometric(dev.id, dev.label)}
                    className="self-start sm:self-center px-3 py-1.5 rounded-lg bg-[#221B17] hover:bg-rose-950/60 border border-[#3A2D25] hover:border-rose-500/40 text-[#C5B7AC] hover:text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{bioRemovingId === dev.id ? 'Removing...' : 'Remove'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Team 2FA Status Directory */}
      <div className="bg-[#171311] border border-[#2C211B] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#2C211B] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-bold text-white">
              Admin &amp; Staff 2FA Status ({adminUsers.length})
            </h3>
            <p className="text-xs text-[#A69385]">
              Super Admins can reset 2-Step Verification if a team member loses or upgrades their phone. Merchant Portal accounts are not affected.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#120F0D] border-b border-[#2C211B] text-[10px] uppercase tracking-wider text-[#8A776B]">
                <th className="py-3 px-4 font-bold">Account</th>
                <th className="py-3 px-4 font-bold">Role</th>
                <th className="py-3 px-4 font-bold">Google Authenticator</th>
                <th className="py-3 px-4 font-bold">Recovery Codes</th>
                {canManageUsers && <th className="py-3 px-4 font-bold text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#241B16]">
              {adminUsers.map((u) => {
                const enabled = Boolean(u.totpEnabled && u.totpSecret);
                const leftCount = Array.isArray(u.totpBackupCodeHashes)
                  ? u.totpBackupCodeHashes.length
                  : 0;
                const isSelf = u.id === currentUser.id;
                return (
                  <tr key={u.id} className="hover:bg-[#1E1713]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">
                        {u.name}{' '}
                        {isSelf && <span className="text-[10px] text-[#DE9E74]">(You)</span>}
                      </div>
                      <div className="text-[11px] text-[#8A776B]">{u.email}</div>
                    </td>
                    <td className="py-3 px-4 capitalize text-[#C5B7AC]">
                      {u.role.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4">
                      {enabled ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="text-[#8A776B]">Not enabled</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#C5B7AC] tabular-nums">
                      {enabled ? `${leftCount} left` : '—'}
                    </td>
                    {canManageUsers && (
                      <td className="py-3 px-4 text-right">
                        {enabled && !isSelf ? (
                          resetTargetId === u.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={resetBusyId === u.id}
                                onClick={() => handleAdminResetOtherUser(u.id, u.name)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                              >
                                {resetBusyId === u.id ? 'Resetting...' : 'Confirm Reset'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setResetTargetId(null)}
                                className="px-2 py-1 rounded-lg bg-[#221B17] text-[#C5B7AC] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setResetTargetId(u.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#221B17] hover:bg-rose-950/60 border border-[#3A2D25] hover:border-rose-500/40 text-[#C5B7AC] hover:text-rose-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset 2FA</span>
                            </button>
                          )
                        ) : (
                          <span className="text-[11px] text-[#6E5B4F]">
                            {isSelf ? 'Manage above' : '—'}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
