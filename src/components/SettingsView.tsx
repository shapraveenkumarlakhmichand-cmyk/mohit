import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderUp,
  HardDriveDownload,
  KeyRound,
  MessageCircle,
  QrCode,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { INDIAN_STATES } from '../constants/erpConstants';
import { FormatDataModal, WorkspaceResetCounts } from './FormatDataModal';
import { OwnerSignaturePad } from './OwnerSignaturePad';
import {
  getStoredCredentials,
  StoredCredentials,
  updateOwnerCredentials,
} from '../services/authService';
import {
  BackupSummary,
  buildFullBackupBundle,
  formatBackupTimestamp,
  FullBackupBundle,
  getBackupFilename,
  getLastManualBackupAt,
  openExternalTabSafely,
  parseAndValidateBackupFile,
  recordManualBackupTimestamp,
  triggerJsonFileDownload,
} from '../services/backupRestoreService';
import {
  BusinessProfile,
  FirebaseConnectionState,
  FirebaseWebConfig,
} from '../types/erp';

interface SettingsViewProps {
  profile: BusinessProfile;
  onSaveProfile: (updated: BusinessProfile) => boolean;
  onBusinessNameChange?: (name: string) => void;
  onCredentialsUpdated?: (creds: StoredCredentials) => void;
  firebaseConfig: FirebaseWebConfig;
  firebaseStatus: FirebaseConnectionState;
  firebaseError: string | null;
  onSaveFirebaseConfig: (config: FirebaseWebConfig) => Promise<{ ok: boolean; error?: string }>;
  onClearFirebaseConfig: () => Promise<void>;
  onRestoreBackup: (bundle: FullBackupBundle) => Promise<{
    ok: boolean;
    syncedToCloud?: boolean;
    error?: string;
  }>;
  onFormatDataEntries?: (options: { keepStockMaster: boolean }) => Promise<void>;
  onFactoryReset?: () => Promise<void>;
  resetCounts?: WorkspaceResetCounts;
  workspaceRevision: number;
}

const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024; // 2 MB

const INPUT_CLASS =
  'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 focus:border-indigo-600 dark:focus:border-cyan-500 transition-colors';

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  onSaveProfile,
  onBusinessNameChange,
  onCredentialsUpdated,
  firebaseConfig,
  firebaseStatus,
  firebaseError,
  onSaveFirebaseConfig,
  onClearFirebaseConfig,
  onRestoreBackup,
  onFormatDataEntries,
  onFactoryReset,
  resetCounts,
  workspaceRevision,
}) => {
  const [form, setForm] = useState<BusinessProfile>(profile);
  const [formatModalMode, setFormatModalMode] = useState<'format-entries' | 'factory-reset' | null>(null);
  const [dangerNotice, setDangerNotice] = useState<string | null>(null);
  const [signatureError, setSignatureError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Firebase Web Config form state
  const [fbForm, setFbForm] = useState<FirebaseWebConfig>(firebaseConfig);
  const [fbBusy, setFbBusy] = useState(false);
  const [fbMessage, setFbMessage] = useState<string | null>(null);
  const [fbLocalError, setFbLocalError] = useState<string | null>(null);

  // Backup & Restore state
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => getLastManualBackupAt());
  const [backupNotice, setBackupNotice] = useState<{
    text: string;
    linkUrl?: string;
    linkLabel?: string;
  } | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    filename: string;
    bundle: FullBackupBundle;
    summary: BackupSummary;
  } | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  // Login Credentials form state
  const [activeUsername, setActiveUsername] = useState(() => getStoredCredentials().username);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState(() => getStoredCredentials().username);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [credError, setCredError] = useState<string | null>(null);
  const [credSuccess, setCredSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (workspaceRevision === 0) return;
    setForm(profile);
    setFbForm(firebaseConfig);
    const latestCreds = getStoredCredentials();
    setActiveUsername(latestCreds.username);
    setNewUsername(latestCreds.username);
  }, [workspaceRevision]);

  const updateField = <K extends keyof BusinessProfile>(key: K, value: BusinessProfile[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current));
    }, 4000);
  };

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSignatureError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setSignatureError('Please select a valid image file (PNG, JPG, WEBP, or SVG).');
      return;
    }

    if (file.size > MAX_SIGNATURE_BYTES) {
      setSignatureError('Signature image must be smaller than 2 MB for local storage.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const base64 = typeof reader.result === 'string' ? reader.result : '';
      if (!base64) {
        setSignatureError('Could not read the selected image.');
        return;
      }
      const nextProfile: BusinessProfile = {
        ...form,
        ownerSignatureBase64: base64,
      };
      setForm(nextProfile);
      onSaveProfile(nextProfile);
      showToast('Owner signature uploaded and saved locally');
    };
    reader.onerror = () => {
      setSignatureError('Failed to process image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveDrawnSignature = (base64Png: string) => {
    setSignatureError(null);
    const nextProfile: BusinessProfile = {
      ...form,
      ownerSignatureBase64: base64Png,
    };
    setForm(nextProfile);
    const saved = onSaveProfile(nextProfile);
    if (saved) {
      showToast('Drawn signature saved locally');
    } else {
      setSignatureError('Unable to save signature. Browser storage quota may be full.');
    }
  };

  const handleRemoveSignature = () => {
    setSignatureError(null);
    const nextProfile: BusinessProfile = {
      ...form,
      ownerSignatureBase64: '',
    };
    setForm(nextProfile);
    onSaveProfile(nextProfile);
    showToast('Owner signature removed');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = onSaveProfile(form);
    if (saved) {
      showToast('Business profile saved to local storage');
    } else {
      setSignatureError('Unable to save profile. Browser storage quota may be full.');
    }
  };

  const handleCredentialsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCredError(null);
    setCredSuccess(null);

    const result = updateOwnerCredentials({
      currentPassword,
      newUsername,
      newPassword,
      confirmPassword,
    });

    if (!result.success) {
      setCredError(result.error || 'Could not update login credentials.');
      return;
    }

    const updatedUsername = result.username || newUsername.trim();
    onCredentialsUpdated?.(getStoredCredentials());
    setActiveUsername(updatedUsername);
    setNewUsername(updatedUsername);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    const successMsg =
      firebaseStatus === 'connected'
        ? 'Username & Password updated and synced to Firebase! Use your new credentials on next login.'
        : 'Username & Password updated! Please use your new credentials on next login.';
    setCredSuccess(successMsg);
    showToast(successMsg);
  };

  const updateFbField = (key: keyof FirebaseWebConfig, value: string) => {
    setFbForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleFirebaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbLocalError(null);
    setFbMessage(null);
    setFbBusy(true);
    const result = await onSaveFirebaseConfig(fbForm);
    setFbBusy(false);

    if (result.ok) {
      const msg = 'Firebase Firestore connected! Cloud backup is now active.';
      setFbMessage(msg);
      showToast(msg);
    } else {
      setFbLocalError(
        result.error ||
          'Could not connect to Firestore. App continues safely in Local Backup Only mode.'
      );
    }
  };

  const handleDisconnectFirebase = async () => {
    setFbLocalError(null);
    setFbMessage(null);
    setFbBusy(true);
    await onClearFirebaseConfig();
    setFbForm({
      apiKey: '',
      authDomain: '',
      projectId: '',
      storageBucket: '',
      messagingSenderId: '',
      appId: '',
    });
    setFbBusy(false);
    setFbMessage('Firebase config cleared. Switched to Local Backup Only.');
  };

  const createAndDownloadBackupFile = (): { filename: string; jsonText: string } => {
    const bundle = buildFullBackupBundle();
    const jsonText = JSON.stringify(bundle, null, 2);
    const filename = getBackupFilename(new Date());
    triggerJsonFileDownload(filename, jsonText);
    const stamped = recordManualBackupTimestamp();
    setLastBackupAt(stamped);
    return { filename, jsonText };
  };

  const handleDownloadFullBackup = () => {
    setBackupError(null);
    const { filename } = createAndDownloadBackupFile();
    const msg = `Full backup downloaded: ${filename}`;
    setBackupNotice({ text: msg });
    showToast(msg);
  };

  const handleSaveToGoogleDrive = () => {
    setBackupError(null);
    const { filename } = createAndDownloadBackupFile();
    const driveUrl = 'https://drive.google.com/drive/my-drive';
    openExternalTabSafely(driveUrl);
    const msg = `Downloaded "${filename}". Drop it into your Google Drive tab to save permanently.`;
    setBackupNotice({
      text: msg,
      linkUrl: driveUrl,
      linkLabel: 'Open Google Drive',
    });
    showToast('Backup downloaded & Google Drive opened');
  };

  const handleTransferViaWhatsApp = async () => {
    setBackupError(null);
    const bundle = buildFullBackupBundle();
    const jsonText = JSON.stringify(bundle, null, 2);
    const filename = getBackupFilename(new Date());
    const reminderText =
      'Attached is my latest Business App Backup file. Upload it in Settings -> Restore Backup.';
    const waUrl = `https://wa.me/?text=${encodeURIComponent(reminderText)}`;

    try {
      const file = new File([jsonText], filename, { type: 'application/json' });
      const nav = window.navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: 'Business App Backup',
          text: reminderText,
        });
        const stamped = recordManualBackupTimestamp();
        setLastBackupAt(stamped);
        setBackupNotice({ text: `Backup "${filename}" shared via native Share sheet.` });
        showToast('Backup shared successfully');
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      // Fall through to desktop download + WhatsApp Web link
    }

    triggerJsonFileDownload(filename, jsonText);
    const stamped = recordManualBackupTimestamp();
    setLastBackupAt(stamped);
    openExternalTabSafely(waUrl);
    setBackupNotice({
      text: `Downloaded "${filename}" and opened WhatsApp Web. Attach the downloaded .json file in your chat.`,
      linkUrl: waUrl,
      linkLabel: 'Open WhatsApp Web',
    });
    showToast('Backup downloaded & WhatsApp Web opened');
  };

  const handleRestoreFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupError(null);
    setBackupNotice(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseAndValidateBackupFile(content);
      if (!parsed.ok) {
        setBackupError(parsed.error);
        return;
      }
      setPendingRestore({
        filename: file.name,
        bundle: parsed.bundle,
        summary: parsed.summary,
      });
    };
    reader.onerror = () => {
      setBackupError('Could not read the selected backup file.');
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setIsRestoring(true);
    setBackupError(null);
    const res = await onRestoreBackup(pendingRestore.bundle);
    setIsRestoring(false);

    if (!res.ok) {
      setBackupError(res.error || 'Failed to restore backup file.');
      setPendingRestore(null);
      return;
    }

    const restoredName = pendingRestore.summary.businessName;
    setPendingRestore(null);
    const msg = res.syncedToCloud
      ? `Backup restored (${restoredName}) and synced to Firebase!`
      : `Backup restored (${restoredName})! App state refreshed.`;
    setBackupNotice({ text: msg });
    showToast(msg);
  };

  return (
    <div className="space-y-6">
      {/* Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-900 dark:bg-emerald-950 px-4 py-3 text-sm font-medium text-white dark:text-emerald-100 shadow-lg max-w-md"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-300 dark:text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Business Settings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Configure legal identity, GST details, bank account, UPI ID, signature, and owner login.
          </p>
        </div>
        {profile.updatedAt && (
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Last saved: {new Date(profile.updatedAt).toLocaleString()}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Main Business Profile Form Column */}
        <form onSubmit={handleSubmit} className="xl:col-span-8 space-y-6">
          {/* Business Identity & GST */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Business Profile &amp; Tax Details
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Used on sales invoices, purchase orders, and financial reports.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="biz-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Business Name
                </label>
                <input
                  id="biz-name"
                  type="text"
                  value={form.businessName}
                  onChange={(e) => {
                    const value = e.target.value;
                    updateField('businessName', value);
                    onBusinessNameChange?.(value);
                  }}
                  placeholder="e.g. Shree Ganesh Traders"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="biz-phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Phone Number
                </label>
                <input
                  id="biz-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  placeholder="+91 98765 43210"
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label
                  htmlFor="biz-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Business Email
                </label>
                <input
                  id="biz-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="accounts@company.com"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="biz-address"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Business Address
                </label>
                <textarea
                  id="biz-address"
                  rows={2}
                  value={form.address}
                  onChange={(e) => updateField('address', e.target.value)}
                  placeholder="Shop No, Street, Market Area, City, PIN"
                  className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 focus:border-indigo-600 dark:focus:border-cyan-500 resize-y transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="biz-state"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  State (Place of Supply)
                </label>
                <select
                  id="biz-state"
                  value={form.state}
                  onChange={(e) => updateField('state', e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option
                    value=""
                    className="bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100"
                  >
                    Select state...
                  </option>
                  {INDIAN_STATES.map((st) => (
                    <option
                      key={st.code}
                      value={st.name}
                      className="bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100"
                    >
                      {st.name} ({st.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="biz-gst"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  GST Number (GSTIN)
                </label>
                <input
                  id="biz-gst"
                  type="text"
                  maxLength={15}
                  value={form.gstNumber}
                  onChange={(e) => updateField('gstNumber', e.target.value.toUpperCase())}
                  placeholder="27ABCDE1234F1Z5"
                  className={`${INPUT_CLASS} font-mono uppercase tabular-nums`}
                />
              </div>
            </div>
          </section>

          {/* Bank & UPI Details */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Bank &amp; UPI Payment Details
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Displayed on invoice footers and used to generate dynamic UPI QR payment codes.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="bank-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Bank Name
                </label>
                <input
                  id="bank-name"
                  type="text"
                  value={form.bankName}
                  onChange={(e) => updateField('bankName', e.target.value)}
                  placeholder="e.g. State Bank of India"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="account-holder"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Account Holder Name
                </label>
                <input
                  id="account-holder"
                  type="text"
                  value={form.accountHolderName}
                  onChange={(e) => updateField('accountHolderName', e.target.value)}
                  placeholder="As per bank records"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="account-number"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Account Number
                </label>
                <input
                  id="account-number"
                  type="text"
                  value={form.accountNumber}
                  onChange={(e) => updateField('accountNumber', e.target.value)}
                  placeholder="e.g. 00001234567890"
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label
                  htmlFor="ifsc-code"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  IFSC Code
                </label>
                <input
                  id="ifsc-code"
                  type="text"
                  maxLength={11}
                  value={form.ifscCode}
                  onChange={(e) => updateField('ifscCode', e.target.value.toUpperCase())}
                  placeholder="SBIN0001234"
                  className={`${INPUT_CLASS} font-mono uppercase tabular-nums`}
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="upi-id"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  UPI ID (for dynamic QR payment codes on invoices)
                </label>
                <input
                  id="upi-id"
                  type="text"
                  value={form.upiId}
                  onChange={(e) => updateField('upiId', e.target.value)}
                  placeholder="businessname@okaxis"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
            </div>
          </section>

          {/* POS & Inventory Rules */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                POS &amp; Inventory Rules
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Control whether cashiers can bill items when stock quantity reaches 0.
              </p>
            </div>

            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(form.allowNegativeStock)}
                onChange={(e) => updateField('allowNegativeStock', e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <div>
                <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                  Allow Negative Stock Billing (Override)
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Off by default: Sales &amp; Billing blocks adding items when stock hits 0. Enable to allow emergency billing below zero.
                </span>
              </div>
            </label>
          </section>

          {/* Submit Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All changes are stored securely in your browser&apos;s local storage.
            </p>
            <button
              type="submit"
              className="h-10 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-cyan-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#111827] whitespace-nowrap shrink-0"
            >
              <Save className="w-4 h-4" />
              <span>Save Business Profile</span>
            </button>
          </div>
        </form>

        {/* Right Column: Owner Signature, Invoice Preview, and Login Credentials */}
        <div className="xl:col-span-4 space-y-6">
          {/* Owner Signature Card (Draw on Screen OR Upload Image) */}
          <OwnerSignaturePad
            currentSignatureBase64={form.ownerSignatureBase64}
            signatureError={signatureError}
            onClearError={() => setSignatureError(null)}
            onSaveDrawnSignature={handleSaveDrawnSignature}
            onUploadSignatureFile={handleSignatureUpload}
            onRemoveSignature={handleRemoveSignature}
          />

          {/* Compact Invoice Footer Preview */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                Invoice Stamp &amp; UPI Readiness
              </h2>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Legal Entity</span>
                <span className="font-medium text-slate-900 dark:text-slate-100 text-right truncate max-w-[180px]">
                  {form.businessName || 'Not set'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">GSTIN</span>
                <span className="font-mono text-slate-900 dark:text-slate-100 text-right">
                  {form.gstNumber || 'Not set'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Bank IFSC</span>
                <span className="font-mono text-slate-900 dark:text-slate-100 text-right">
                  {form.ifscCode || 'Not set'}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2.5">
                <QrCode className="w-4 h-4 text-indigo-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    UPI Payment Handle
                  </p>
                  <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">
                    {form.upiId ? `upi://pay?pa=${form.upiId}` : 'Add UPI ID to enable invoice QR'}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Login Credentials / Change Username & Password Card */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3 flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  Login Credentials
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Change Username &amp; Password · Active:{' '}
                  <span className="font-mono text-slate-700 dark:text-cyan-300">
                    {activeUsername}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswords((prev) => !prev)}
                aria-label={showPasswords ? 'Hide password fields' : 'Show password fields'}
                className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {credError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 px-3 py-2.5 text-xs text-red-800 dark:text-red-200"
              >
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <span>{credError}</span>
              </div>
            )}

            {credSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-200"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>{credSuccess}</span>
              </div>
            )}

            <form onSubmit={handleCredentialsSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="cred-current-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Current Password
                </label>
                <input
                  id="cred-current-password"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="cred-new-username"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  New Username
                </label>
                <input
                  id="cred-new-username"
                  type="text"
                  autoComplete="username"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Enter new username"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="cred-new-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  New Password
                </label>
                <input
                  id="cred-new-password"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="cred-confirm-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm New Password
                </label>
                <input
                  id="cred-confirm-password"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className={INPUT_CLASS}
                />
              </div>

              <button
                type="submit"
                className="w-full h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-cyan-400"
              >
                <KeyRound className="w-4 h-4" />
                <span>Update Login Credentials</span>
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Database & Cloud Sync (Firebase Firestore Spark Plan) */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center text-indigo-700 dark:text-cyan-400 shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Database &amp; Cloud Sync (Firebase Firestore · Free Spark Plan)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Paste your Firebase Web Config from Firebase Console → Project Settings → Your Apps.
                Every save writes to both localStorage and Firestore.
              </p>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap self-start sm:self-auto ${
              firebaseStatus === 'connected'
                ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-700 dark:text-slate-300'
            }`}
          >
            {firebaseStatus === 'connected' ? (
              <>
                <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Firebase: Connected (Cloud Safe)</span>
              </>
            ) : firebaseStatus === 'connecting' ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                <span>Connecting to Firestore...</span>
              </>
            ) : (
              <>
                <CloudOff className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>Local Backup Only</span>
              </>
            )}
          </div>
        </div>

        {(fbLocalError || firebaseError) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200"
          >
            <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">{fbLocalError || firebaseError}</p>
              <p className="opacity-85 mt-0.5">
                Offline localStorage backup remains active so no data is lost.
              </p>
            </div>
          </div>
        )}

        {fbMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>{fbMessage}</span>
          </div>
        )}

        <form onSubmit={handleFirebaseSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="fb-api-key"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                apiKey
              </label>
              <input
                id="fb-api-key"
                type="text"
                value={fbForm.apiKey}
                onChange={(e) => updateFbField('apiKey', e.target.value)}
                placeholder="AIzaSy..."
                className={`${INPUT_CLASS} font-mono text-xs`}
              />
            </div>

            <div>
              <label
                htmlFor="fb-auth-domain"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                authDomain
              </label>
              <input
                id="fb-auth-domain"
                type="text"
                value={fbForm.authDomain}
                onChange={(e) => updateFbField('authDomain', e.target.value)}
                placeholder="your-app.firebaseapp.com"
                className={`${INPUT_CLASS} font-mono text-xs`}
              />
            </div>

            <div>
              <label
                htmlFor="fb-project-id"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                projectId
              </label>
              <input
                id="fb-project-id"
                type="text"
                value={fbForm.projectId}
                onChange={(e) => updateFbField('projectId', e.target.value)}
                placeholder="your-project-id"
                className={`${INPUT_CLASS} font-mono text-xs`}
              />
            </div>

            <div>
              <label
                htmlFor="fb-storage-bucket"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                storageBucket
              </label>
              <input
                id="fb-storage-bucket"
                type="text"
                value={fbForm.storageBucket}
                onChange={(e) => updateFbField('storageBucket', e.target.value)}
                placeholder="your-app.firebasestorage.app"
                className={`${INPUT_CLASS} font-mono text-xs`}
              />
            </div>

            <div>
              <label
                htmlFor="fb-messaging-sender"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                messagingSenderId
              </label>
              <input
                id="fb-messaging-sender"
                type="text"
                value={fbForm.messagingSenderId}
                onChange={(e) => updateFbField('messagingSenderId', e.target.value)}
                placeholder="123456789012"
                className={`${INPUT_CLASS} font-mono text-xs`}
              />
            </div>

            <div>
              <label
                htmlFor="fb-app-id"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                appId
              </label>
              <input
                id="fb-app-id"
                type="text"
                value={fbForm.appId}
                onChange={(e) => updateFbField('appId', e.target.value)}
                placeholder="1:123456789012:web:abc123"
                className={`${INPUT_CLASS} font-mono text-xs`}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Tip: In Firebase Console → Firestore Database → Rules, allow read/write on{' '}
              <code className="font-mono text-slate-700 dark:text-cyan-300">erp_workspace</code>{' '}
              for quick personal Spark-plan backup.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              {(fbForm.apiKey || fbForm.projectId || firebaseStatus === 'connected') && (
                <button
                  type="button"
                  disabled={fbBusy}
                  onClick={handleDisconnectFirebase}
                  className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                  <span>Disconnect</span>
                </button>
              )}
              <button
                type="submit"
                disabled={fbBusy}
                className="h-10 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                {fbBusy ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                <span>{fbBusy ? 'Connecting...' : 'Save & Connect Firebase'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Backup & Restore (Pendrive / Google Drive / WhatsApp) */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
              <HardDriveDownload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Backup &amp; Restore (Pendrive / Google Drive / WhatsApp)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                100% free full offline backup including Business Profile, Signature, Login Settings,
                Stock, Customers, Bills, Staff, and Cloud Configs.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap self-start sm:self-auto">
            <Clock className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <span className="tabular-nums">
              {lastBackupAt
                ? `Last Backup: ${formatBackupTimestamp(lastBackupAt)}`
                : 'Last Backup: Not taken yet'}
            </span>
          </div>
        </div>

        {backupError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs text-red-800 dark:text-red-200"
          >
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <span>{backupError}</span>
          </div>
        )}

        {backupNotice && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>{backupNotice.text}</span>
            </div>
            {backupNotice.linkUrl && (
              <a
                href={backupNotice.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-cyan-300 underline underline-offset-2 whitespace-nowrap"
              >
                <span>{backupNotice.linkLabel || 'Open Link'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        <input
          ref={restoreFileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleRestoreFileSelected}
          className="sr-only"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={handleDownloadFullBackup}
            className="min-h-[46px] px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download Full Backup (.json)</span>
          </button>

          <button
            type="button"
            onClick={handleSaveToGoogleDrive}
            className="min-h-[46px] px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <FolderUp className="w-4 h-4 text-cyan-500 shrink-0" />
            <span>Save to Google Drive</span>
          </button>

          <button
            type="button"
            onClick={handleTransferViaWhatsApp}
            className="min-h-[46px] px-4 py-2.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Transfer Backup via WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={() => restoreFileInputRef.current?.click()}
            className="min-h-[46px] px-4 py-2.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-amber-900 dark:text-amber-200 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Upload className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>Restore from Backup File</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Copy the downloaded <code className="font-mono text-slate-700 dark:text-cyan-300">.json</code>{' '}
          file to a USB pendrive, Google Drive folder, or send it to your own WhatsApp number.
          Restore works anytime on any device.
        </p>
      </section>

      {/* Danger Zone: Format Data Entries & Factory Reset */}
      {onFormatDataEntries && resetCounts && (
        <section
          aria-labelledby="danger-zone-heading"
          className="bg-white dark:bg-[#111827] border border-rose-200 dark:border-rose-500/40 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rose-100 dark:border-rose-500/20 pb-3.5">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <h2
                  id="danger-zone-heading"
                  className="font-display text-base font-bold text-rose-700 dark:text-rose-400"
                >
                  Danger Zone — Reset &amp; Format Data
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Safely clear all transaction entries with 2-step confirmation. Always take a JSON backup first.
                </p>
              </div>
            </div>
          </div>

          {dangerNotice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{dangerNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20 p-4 flex flex-col justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Format Data Entries
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Clears Sales Bills, Purchases, Credit/Debit Notes, Receipts, Payments, Expenses,
                  To (Transfer) vouchers, Orders, Parties, Bank entries, Staff &amp; Stock
                  (optional toggle to keep Stock Master items). Keeps Business Profile, Owner
                  Signature, Login Credentials, Firebase Config &amp; Google Sheet URL intact.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDangerNotice(null);
                  setFormatModalMode('format-entries');
                }}
                className="h-10 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors w-full sm:w-auto self-start"
              >
                <Trash2 className="w-4 h-4" />
                <span>Format Data Entries</span>
              </button>
            </div>

            {onFactoryReset && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] p-4 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Factory Reset Everything
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    Completely wipes all data entries AND resets Business Profile, Owner Signature,
                    Login Credentials, Firebase Config, and Google Sheet Sync URL back to default.
                    Use only when starting a brand-new device or business.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDangerNotice(null);
                    setFormatModalMode('factory-reset');
                  }}
                  className="h-10 px-4 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-transparent hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors w-full sm:w-auto self-start"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>Factory Reset Everything</span>
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {onFormatDataEntries && resetCounts && (
        <FormatDataModal
          open={formatModalMode !== null}
          mode={formatModalMode || 'format-entries'}
          businessName={profile.businessName}
          firebaseConnected={firebaseStatus === 'connected'}
          counts={resetCounts}
          onBackupTaken={(iso) => setLastBackupAt(iso)}
          onClose={() => setFormatModalMode(null)}
          onConfirmFormat={async (options) => {
            await onFormatDataEntries(options);
            setDangerNotice(
              options.keepStockMaster
                ? 'All transaction entries cleared. Stock Master items, profile, signature & sync settings were kept intact.'
                : 'All data entries cleared from local storage' +
                    (firebaseStatus === 'connected' ? ' and Firebase Firestore.' : '.') +
                    ' Profile, signature & sync settings were kept intact.'
            );
          }}
          onConfirmFactoryReset={async () => {
            if (onFactoryReset) {
              await onFactoryReset();
            }
          }}
        />
      )}

      {/* Restore Confirmation Modal */}
      {pendingRestore && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 dark:bg-black/80 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3
                  id="restore-confirm-title"
                  className="font-display text-base font-bold text-slate-900 dark:text-slate-50"
                >
                  Confirm Backup Restore
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[340px]">
                  File: {pendingRestore.filename}
                </p>
              </div>
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => setPendingRestore(null)}
                aria-label="Cancel restore"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Business Name</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {pendingRestore.summary.businessName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Backup Date</span>
                  <span className="font-mono text-slate-900 dark:text-cyan-300 tabular-nums">
                    {formatBackupTimestamp(pendingRestore.summary.exportedAt)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] px-3 py-2">
                  <span className="text-slate-500 dark:text-slate-400 block">Stock Items</span>
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {pendingRestore.summary.inventoryCount}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] px-3 py-2">
                  <span className="text-slate-500 dark:text-slate-400 block">Customers</span>
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {pendingRestore.summary.customersCount}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] px-3 py-2">
                  <span className="text-slate-500 dark:text-slate-400 block">Sales / Bills</span>
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {pendingRestore.summary.billsCount}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] px-3 py-2">
                  <span className="text-slate-500 dark:text-slate-400 block">Ledger Entries</span>
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {pendingRestore.summary.transactionsCount}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] px-3 py-2">
                  <span className="text-slate-500 dark:text-slate-400 block">Staff Records</span>
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {pendingRestore.summary.staffCount}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17] px-3 py-2">
                  <span className="text-slate-500 dark:text-slate-400 block">Extras</span>
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    {[
                      pendingRestore.summary.hasSignature ? 'Signature' : null,
                      pendingRestore.summary.hasLoginCredentials ? 'Login' : null,
                      pendingRestore.summary.hasFirebaseConfig ? 'Firebase' : null,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Profile'}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                Restoring this file will overwrite your current local data
                {firebaseStatus === 'connected' ? ' and sync the restored data to Firebase' : ''}.
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => setPendingRestore(null)}
                className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isRestoring}
                onClick={handleConfirmRestore}
                className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                {isRestoring ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{isRestoring ? 'Restoring...' : 'Confirm & Restore Backup'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
