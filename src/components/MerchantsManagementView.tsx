import React, { useState, useMemo } from 'react';
import { useERP } from '../context/ERPContext';
import { MerchantAccessLevel, User } from '../types/erp';
import { generateRandomPassword } from '../utils/passwordHash';
import {
  Store,
  Building2,
  UserPlus,
  Edit2,
  Trash2,
  Key,
  ShieldCheck,
  Check,
  X,
  Search,
  AlertCircle,
  MapPin,
  Clock,
  Scale,
  Tag,
  Crown,
  ShoppingBag,
  Users,
  CheckCircle2,
  ShieldAlert,
  Calendar,
} from 'lucide-react';
import { SpecialRatesModal } from './SpecialRatesModal';
import {
  countActiveSpecialRates,
  findLinkedCustomerForMerchant,
} from '../utils/merchantPricing';
import { evaluateMerchantOutstandingHold } from '../utils/merchantRules';
import {
  computeDueDateFromTerms,
  formatPaymentTermsLabel,
  resolveAccountPaymentTermsDays,
} from '../utils/paymentTerms';

interface MerchantsManagementViewProps {
  initialBranchFilter?: string;
  initialOpenCreate?: boolean;
}

export const MerchantsManagementView: React.FC<MerchantsManagementViewProps> = ({
  initialBranchFilter = 'ALL',
  initialOpenCreate = false,
}) => {
  const { users, createUser, updateUser, deleteUser, invoices, customers, updateCustomer } = useERP();

  const [search, setSearch] = useState('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState(initialBranchFilter);
  const [accessFilter, setAccessFilter] = useState<'ALL' | 'ceo' | 'staff'>('ALL');
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal State for Add / Edit Merchant
  const [isModalOpen, setIsModalOpen] = useState(initialOpenCreate);
  const [editingMerchant, setEditingMerchant] = useState<User | null>(null);

  // Form State
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [merchantAccessLevel, setMerchantAccessLevel] = useState<MerchantAccessLevel>('ceo');
  const [linkedCeoUserId, setLinkedCeoUserId] = useState<string>('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [branch, setBranch] = useState('Durban Central');
  const [customBranch, setCustomBranch] = useState('');
  const [merchantStoreName, setMerchantStoreName] = useState('');
  const [merchantPhone, setMerchantPhone] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [bypassLoginHours, setBypassLoginHours] = useState(false);
  const [allowedLoginStart, setAllowedLoginStart] = useState('');
  const [allowedLoginEnd, setAllowedLoginEnd] = useState('');
  const [customMoqUnits, setCustomMoqUnits] = useState('');
  const [customMinOrderValue, setCustomMinOrderValue] = useState('');
  const [outstandingOrderBlockLimit, setOutstandingOrderBlockLimit] = useState('');
  const [paymentTermsMode, setPaymentTermsMode] = useState<'none' | 'days'>('days');
  const [paymentTermsDaysInput, setPaymentTermsDaysInput] = useState('30');

  // Optional Dual-Login Creation (Create CEO + Staff Ordering login together)
  const [alsoCreateStaffLogin, setAlsoCreateStaffLogin] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [formLoading, setFormLoading] = useState(false);

  // Password reset modal state
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [targetUserForReset, setTargetUserForReset] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');

  // Delete confirmation modal state
  const [targetMerchantToDelete, setTargetMerchantToDelete] = useState<User | null>(null);

  // Special Rates modal state
  const [targetMerchantForRates, setTargetMerchantForRates] = useState<User | null>(null);

  // Quick Payment Due Date Terms modal state
  const [targetMerchantForTerms, setTargetMerchantForTerms] = useState<User | null>(null);
  const [quickTermsMode, setQuickTermsMode] = useState<'none' | 'days'>('days');
  const [quickTermsDaysInput, setQuickTermsDaysInput] = useState('30');
  const [savingQuickTerms, setSavingQuickTerms] = useState(false);

  // Default suggested branches
  const PRESET_BRANCHES = [
    'Durban Central',
    'Johannesburg North - Sandton',
    'Johannesburg South',
    'Cape Town Metro',
    'Pretoria East',
    'Gqeberha (Port Elizabeth)',
    'Bloemfontein',
  ];

  // Filter only merchant users
  const merchantUsers = useMemo(() => {
    return users.filter((u) => u.role === 'merchant');
  }, [users]);

  const ceoMerchantCount = useMemo(
    () => merchantUsers.filter((m) => m.merchantAccessLevel !== 'staff').length,
    [merchantUsers]
  );
  const staffMerchantCount = useMemo(
    () => merchantUsers.filter((m) => m.merchantAccessLevel === 'staff').length,
    [merchantUsers]
  );

  // Aggregate branch statistics
  const branchStats = useMemo(() => {
    const stats: Record<string, { merchantCount: number; invoiceCount: number; totalVolume: number }> = {};

    // Group merchants
    merchantUsers.forEach((m) => {
      const b = m.branch || 'Unassigned';
      if (!stats[b]) stats[b] = { merchantCount: 0, invoiceCount: 0, totalVolume: 0 };
      stats[b].merchantCount += 1;
    });

    // Group invoices
    invoices.forEach((inv) => {
      const b = inv.branch || inv.branchName || 'Main Branch';
      if (!stats[b]) stats[b] = { merchantCount: 0, invoiceCount: 0, totalVolume: 0 };
      stats[b].invoiceCount += 1;
      stats[b].totalVolume += inv.grandTotal || 0;
    });

    return stats;
  }, [merchantUsers, invoices]);

  // Filtered merchants
  const filteredMerchants = useMemo(() => {
    return merchantUsers.filter((m) => {
      const matchesSearch =
        (m.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (m.email || '').toLowerCase().includes(search.toLowerCase()) ||
        (m.username || '').toLowerCase().includes(search.toLowerCase()) ||
        (m.branch || '').toLowerCase().includes(search.toLowerCase()) ||
        (m.merchantStoreName || '').toLowerCase().includes(search.toLowerCase());

      const matchesBranch =
        selectedBranchFilter === 'ALL' || m.branch === selectedBranchFilter;

      const resolvedLevel: MerchantAccessLevel = m.merchantAccessLevel === 'staff' ? 'staff' : 'ceo';
      const matchesAccess = accessFilter === 'ALL' || resolvedLevel === accessFilter;

      return matchesSearch && matchesBranch && matchesAccess;
    });
  }, [merchantUsers, search, selectedBranchFilter, accessFilter]);

  const handleCustomerSelect = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) return;
    const c = customers.find((cust) => cust.id === custId);
    if (c) {
      setName(c.primaryContact || c.registeredName);
      if (c.primaryEmail) setEmail(c.primaryEmail.toLowerCase());
      if (c.accountCode) setUsername(c.accountCode.toLowerCase());
      setMerchantStoreName(c.tradingName || c.registeredName);
      if (c.primaryPhone) setMerchantPhone(c.primaryPhone);
      const branchName = c.branches?.[0]?.branchName;
      if (branchName) {
        if (PRESET_BRANCHES.includes(branchName)) {
          setBranch(branchName);
          setCustomBranch('');
        } else {
          setBranch('CUSTOM');
          setCustomBranch(branchName);
        }
      }
    }
  };

  const openAddModal = (defaultLevel: MerchantAccessLevel = 'ceo') => {
    setEditingMerchant(null);
    setSelectedCustomerId('');
    setMerchantAccessLevel(defaultLevel);
    setLinkedCeoUserId('');
    setName('');
    setEmail('');
    setUsername('');
    setPassword('');
    setBranch('Durban Central');
    setCustomBranch('');
    setMerchantStoreName('');
    setMerchantPhone('');
    setStatus('active');
    setBypassLoginHours(false);
    setAllowedLoginStart('');
    setAllowedLoginEnd('');
    setCustomMoqUnits('');
    setCustomMinOrderValue('');
    setOutstandingOrderBlockLimit('');
    setPaymentTermsMode('days');
    setPaymentTermsDaysInput('30');
    setAlsoCreateStaffLogin(false);
    setStaffName('');
    setStaffEmail('');
    setStaffUsername('');
    setStaffPassword('');
    setFormError(null);
    setIsModalOpen(true);
  };

  const openAddStaffForMerchant = (ceoMerchant: User) => {
    setEditingMerchant(null);
    setMerchantAccessLevel('staff');
    setLinkedCeoUserId(ceoMerchant.id);
    setSelectedCustomerId(ceoMerchant.customerId || '');
    const storeBase = ceoMerchant.merchantStoreName || ceoMerchant.customerName || ceoMerchant.name;
    setName(`${storeBase} Ordering Staff`);
    const baseUserSlug = (ceoMerchant.username || ceoMerchant.email.split('@')[0] || 'store')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');
    const emailDomain = ceoMerchant.email.includes('@') ? ceoMerchant.email.split('@')[1] : 'savoure.co.za';
    setEmail(`${baseUserSlug}.staff@${emailDomain}`);
    setUsername(`${baseUserSlug}_staff`);
    setPassword('');
    const isPreset = PRESET_BRANCHES.includes(ceoMerchant.branch || '');
    if (isPreset) {
      setBranch(ceoMerchant.branch || 'Durban Central');
      setCustomBranch('');
    } else {
      setBranch('CUSTOM');
      setCustomBranch(ceoMerchant.branch || '');
    }
    setMerchantStoreName(ceoMerchant.merchantStoreName || '');
    setMerchantPhone(ceoMerchant.merchantPhone || '');
    setStatus('active');
    setBypassLoginHours(Boolean(ceoMerchant.bypassLoginHours));
    setAllowedLoginStart(ceoMerchant.allowedLoginStart || '');
    setAllowedLoginEnd(ceoMerchant.allowedLoginEnd || '');
    setCustomMoqUnits(ceoMerchant.customMoqUnits ? String(ceoMerchant.customMoqUnits) : '');
    setCustomMinOrderValue(ceoMerchant.customMinOrderValue ? String(ceoMerchant.customMinOrderValue) : '');
    setOutstandingOrderBlockLimit(
      ceoMerchant.outstandingOrderBlockLimit ? String(ceoMerchant.outstandingOrderBlockLimit) : ''
    );
    const parentCust = findLinkedCustomerForMerchant(ceoMerchant, customers);
    const resolvedParentTerms = resolveAccountPaymentTermsDays(ceoMerchant, parentCust);
    if (resolvedParentTerms === null) {
      setPaymentTermsMode('none');
      setPaymentTermsDaysInput('');
    } else {
      setPaymentTermsMode('days');
      setPaymentTermsDaysInput(String(resolvedParentTerms));
    }
    setAlsoCreateStaffLogin(false);
    setStaffName('');
    setStaffEmail('');
    setStaffUsername('');
    setStaffPassword('');
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (m: User) => {
    setEditingMerchant(m);
    setSelectedCustomerId(m.customerId || '');
    setMerchantAccessLevel(m.merchantAccessLevel === 'staff' ? 'staff' : 'ceo');
    setLinkedCeoUserId(m.linkedCeoUserId || '');
    setName(m.name || '');
    setEmail(m.email || '');
    setUsername(m.username || '');
    setPassword('');
    const isPreset = PRESET_BRANCHES.includes(m.branch || '');
    if (isPreset) {
      setBranch(m.branch || 'Durban Central');
      setCustomBranch('');
    } else {
      setBranch('CUSTOM');
      setCustomBranch(m.branch || '');
    }
    setMerchantStoreName(m.merchantStoreName || '');
    setMerchantPhone(m.merchantPhone || '');
    setStatus(m.status || 'active');
    setBypassLoginHours(Boolean(m.bypassLoginHours));
    setAllowedLoginStart(m.allowedLoginStart || '');
    setAllowedLoginEnd(m.allowedLoginEnd || '');
    setCustomMoqUnits(m.customMoqUnits ? String(m.customMoqUnits) : '');
    setCustomMinOrderValue(m.customMinOrderValue ? String(m.customMinOrderValue) : '');
    setOutstandingOrderBlockLimit(
      m.outstandingOrderBlockLimit ? String(m.outstandingOrderBlockLimit) : ''
    );
    const linkedCustForEdit = findLinkedCustomerForMerchant(m, customers);
    const resolvedEditTerms = resolveAccountPaymentTermsDays(m, linkedCustForEdit);
    if (resolvedEditTerms === null) {
      setPaymentTermsMode('none');
      setPaymentTermsDaysInput('');
    } else {
      setPaymentTermsMode('days');
      setPaymentTermsDaysInput(String(resolvedEditTerms));
    }
    setAlsoCreateStaffLogin(false);
    setStaffName('');
    setStaffEmail('');
    setStaffUsername('');
    setStaffPassword('');
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSaveMerchant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      setFormError('Name and Email are required.');
      return;
    }

    const assignedBranch = branch === 'CUSTOM' ? customBranch.trim() : branch;
    if (!assignedBranch) {
      setFormError('Please specify the merchant branch name.');
      return;
    }

    if (!editingMerchant && merchantAccessLevel === 'ceo' && alsoCreateStaffLogin) {
      if (!staffName.trim() || !staffEmail.trim() || !staffPassword.trim()) {
        setFormError('Please fill in Staff Name, Staff Email, and Staff Password to create both logins.');
        return;
      }
      if (staffEmail.trim().toLowerCase() === email.trim().toLowerCase()) {
        setFormError('Accounts Team Email and Staff Email must be different so each login stays separate.');
        return;
      }
      if (
        username.trim() &&
        staffUsername.trim() &&
        username.trim().toLowerCase() === staffUsername.trim().toLowerCase()
      ) {
        setFormError('Accounts Team Username and Staff Username must be different.');
        return;
      }
    }

    const linkedCust = customers.find((c) => c.id === selectedCustomerId);
    const parentCeo = linkedCeoUserId ? merchantUsers.find((u) => u.id === linkedCeoUserId) : undefined;

    setFormLoading(true);
    setFormError(null);

    const parsedMoqUnits = customMoqUnits ? Math.max(0, Number(customMoqUnits) || 0) : 0;
    const parsedMinOrderValue = customMinOrderValue ? Math.max(0, Number(customMinOrderValue) || 0) : 0;
    const parsedOutstandingLimit = outstandingOrderBlockLimit
      ? Math.max(0, Number(outstandingOrderBlockLimit) || 0)
      : 0;
    const parsedPaymentTermsDays: number | null =
      paymentTermsMode === 'none'
        ? null
        : (() => {
            const num = Math.round(Number(paymentTermsDaysInput) || 0);
            return num <= 0 ? null : num;
          })();
    const resolvedStoreName =
      merchantStoreName.trim() || linkedCust?.tradingName || `${assignedBranch} Wholesale Depot`;

    try {
      if (editingMerchant) {
        await updateUser(editingMerchant.id, {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          username: username.trim().toLowerCase() || undefined,
          merchantAccessLevel,
          linkedCeoUserId: merchantAccessLevel === 'staff' ? linkedCeoUserId || undefined : undefined,
          customerId: selectedCustomerId || undefined,
          customerName: linkedCust?.registeredName || undefined,
          branch: assignedBranch,
          merchantStoreName: merchantStoreName.trim() || linkedCust?.tradingName || undefined,
          merchantPhone: merchantPhone.trim() || undefined,
          status,
          bypassLoginHours,
          allowedLoginStart: allowedLoginStart.trim() || '',
          allowedLoginEnd: allowedLoginEnd.trim() || '',
          customMoqUnits: parsedMoqUnits,
          customMinOrderValue: parsedMinOrderValue,
          outstandingOrderBlockLimit: parsedOutstandingLimit,
          paymentTermsDays: parsedPaymentTermsDays,
          ...(password.trim() ? { password: password.trim() } : {}),
        });
        if (linkedCust) {
          await updateCustomer(linkedCust.id, {
            paymentTermsDays: parsedPaymentTermsDays === null ? 0 : parsedPaymentTermsDays,
          });
        }
        setActionBanner({
          type: 'success',
          text: `Updated ${name.trim()} (${merchantAccessLevel === 'staff' ? 'Staff · Ordering Only' : 'Accounts Team · Full Access'}).`,
        });
      } else {
        const providedPrimaryPassword = password.trim();
        const generatedPrimaryPassword = providedPrimaryPassword ? undefined : generateRandomPassword();
        const createdPrimary = await createUser({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          username: username.trim().toLowerCase() || undefined,
          password: providedPrimaryPassword || generatedPrimaryPassword!,
          role: 'merchant',
          merchantAccessLevel,
          linkedCeoUserId: merchantAccessLevel === 'staff' ? linkedCeoUserId || undefined : undefined,
          customerId: selectedCustomerId || undefined,
          customerName: linkedCust?.registeredName || parentCeo?.customerName || undefined,
          branch: assignedBranch,
          merchantStoreName: resolvedStoreName,
          merchantPhone: merchantPhone.trim() || undefined,
          status,
          bypassLoginHours,
          allowedLoginStart: allowedLoginStart.trim() || '',
          allowedLoginEnd: allowedLoginEnd.trim() || '',
          customMoqUnits: parsedMoqUnits,
          customMinOrderValue: parsedMinOrderValue,
          outstandingOrderBlockLimit: parsedOutstandingLimit,
          paymentTermsDays: parsedPaymentTermsDays,
          specialRates: linkedCust?.specialRates || parentCeo?.specialRates,
          specialDiscountPercent: linkedCust?.specialDiscountPercent ?? parentCeo?.specialDiscountPercent,
          permissions: {
            manageUsers: false,
            invoices: merchantAccessLevel !== 'staff',
            deliveryNotes: false,
            quotations: false,
            payments: false,
            customers: false,
            catalog: true,
            reports: false,
            crmLeads: false,
            databaseExplorer: false,
            companySettings: false,
          },
        });

        if (merchantAccessLevel === 'ceo' && alsoCreateStaffLogin) {
          await createUser({
            name: staffName.trim(),
            email: staffEmail.trim().toLowerCase(),
            username: staffUsername.trim().toLowerCase() || undefined,
            password: staffPassword.trim(),
            role: 'merchant',
            merchantAccessLevel: 'staff',
            linkedCeoUserId: createdPrimary.id,
            customerId: selectedCustomerId || undefined,
            customerName: linkedCust?.registeredName || undefined,
            branch: assignedBranch,
            merchantStoreName: resolvedStoreName,
            merchantPhone: merchantPhone.trim() || undefined,
            status,
            bypassLoginHours,
            allowedLoginStart: allowedLoginStart.trim() || '',
            allowedLoginEnd: allowedLoginEnd.trim() || '',
            customMoqUnits: parsedMoqUnits,
            customMinOrderValue: parsedMinOrderValue,
            outstandingOrderBlockLimit: parsedOutstandingLimit,
            paymentTermsDays: parsedPaymentTermsDays,
            specialRates: linkedCust?.specialRates,
            specialDiscountPercent: linkedCust?.specialDiscountPercent,
            permissions: {
              manageUsers: false,
              invoices: false,
              deliveryNotes: false,
              quotations: false,
              payments: false,
              customers: false,
              catalog: true,
              reports: false,
              crmLeads: false,
              databaseExplorer: false,
              companySettings: false,
            },
          });
          setActionBanner({
            type: 'success',
            text: `Created both Accounts Team (${email.trim().toLowerCase()}) and Staff Ordering (${staffEmail.trim().toLowerCase()}) logins for ${resolvedStoreName}.${generatedPrimaryPassword ? ` Temp password: ${generatedPrimaryPassword}` : ''}`,
          });
        } else {
          setActionBanner({
            type: 'success',
            text: `Created ${merchantAccessLevel === 'staff' ? 'Staff Ordering' : 'Accounts Team Full-Access'} login for ${resolvedStoreName}.${generatedPrimaryPassword ? ` Temp password: ${generatedPrimaryPassword}` : ''}`,
          });
        }
      }
      if (linkedCust && !editingMerchant) {
        await updateCustomer(linkedCust.id, {
          paymentTermsDays: parsedPaymentTermsDays === null ? 0 : parsedPaymentTermsDays,
        });
      }
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err.message || 'Failed to save merchant.');
    } finally {
      setFormLoading(false);
    }
  };

  const openQuickTermsModal = (m: User) => {
    const linkedCust = findLinkedCustomerForMerchant(m, customers);
    const resolved = resolveAccountPaymentTermsDays(m, linkedCust);
    setTargetMerchantForTerms(m);
    if (resolved === null) {
      setQuickTermsMode('none');
      setQuickTermsDaysInput('');
    } else {
      setQuickTermsMode('days');
      setQuickTermsDaysInput(String(resolved));
    }
  };

  const handleSaveQuickTerms = async (modeOverride?: 'none' | 'days', daysOverride?: number) => {
    if (!targetMerchantForTerms || savingQuickTerms) return;
    const mode = modeOverride ?? quickTermsMode;
    const nextDays: number | null =
      mode === 'none'
        ? null
        : (() => {
            const raw = daysOverride !== undefined ? daysOverride : Number(quickTermsDaysInput);
            const rounded = Math.round(raw || 0);
            return rounded <= 0 ? null : rounded;
          })();

    setSavingQuickTerms(true);
    try {
      const m = targetMerchantForTerms;
      const linkedCust = findLinkedCustomerForMerchant(m, customers);
      await updateUser(m.id, { paymentTermsDays: nextDays });

      // Keep paired logins & linked customer record in sync so auto-generated invoices always match
      const pairedMerchants = merchantUsers.filter(
        (u) =>
          u.id !== m.id &&
          ((m.customerId && u.customerId === m.customerId) ||
            u.linkedCeoUserId === m.id ||
            (m.linkedCeoUserId && (u.id === m.linkedCeoUserId || u.linkedCeoUserId === m.linkedCeoUserId)))
      );
      for (const peer of pairedMerchants) {
        await updateUser(peer.id, { paymentTermsDays: nextDays });
      }
      if (linkedCust) {
        await updateCustomer(linkedCust.id, {
          paymentTermsDays: nextDays === null ? 0 : nextDays,
        });
      }

      setActionBanner({
        type: 'success',
        text: `Payment due date for ${m.merchantStoreName || m.name} set to ${formatPaymentTermsLabel(nextDays)}.`,
      });
      setTargetMerchantForTerms(null);
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err?.message || 'Failed to update payment due date terms.',
      });
    } finally {
      setSavingQuickTerms(false);
    }
  };

  const confirmDeleteMerchant = async () => {
    if (!targetMerchantToDelete) return;
    try {
      await deleteUser(targetMerchantToDelete.id);
      setActionBanner({
        type: 'success',
        text: `Removed merchant login "${targetMerchantToDelete.name}".`,
      });
      setTargetMerchantToDelete(null);
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err.message || 'Failed to delete merchant.',
      });
      setTargetMerchantToDelete(null);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserForReset || !newPassword.trim()) return;
    try {
      await updateUser(targetUserForReset.id, { password: newPassword.trim() });
      setIsResetPasswordModalOpen(false);
      setActionBanner({
        type: 'success',
        text: `Password updated for ${targetUserForReset.name} (${targetUserForReset.email}).`,
      });
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err.message || 'Failed to update password.',
      });
    }
  };

  return (
    <div className="space-y-8 max-w-7xl">
      {/* Top Header */}
      <div className="bg-[#171311] border border-[#2C211B] rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#C98A5B]/15 text-[#DE9E74] text-xs font-bold uppercase tracking-wider mb-2">
              <Store className="w-3.5 h-3.5" />
              <span>Multi-Branch Access Control</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-white tracking-tight">
              Merchant & Branch Management
            </h1>
            <p className="mt-1 text-xs text-[#A69385]">
              Configure merchant accounts and assign them to specific branches. When a merchant logs in, they can only view and create invoices for their designated branch.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => openAddModal('staff')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#221B17] hover:bg-[#2C211B] border border-[#3A2D25] text-[#EDE6DE] font-semibold text-xs transition-all cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4 text-[#DE9E74]" />
              <span>Add Staff Ordering Login</span>
            </button>

            <button
              onClick={() => openAddModal('ceo')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#C98A5B] to-[#DE9E74] text-[#120F0D] font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add Merchant Login</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {actionBanner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            actionBanner.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-800/70 text-emerald-200'
              : 'bg-red-950/70 border-red-800/70 text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            <span>{actionBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Branch Summaries */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#171311] border border-[#2C211B] rounded-xl p-5">
          <span className="text-[11px] font-serif uppercase tracking-wider text-[#A69385]">Merchant Logins</span>
          <div className="mt-2 text-2xl font-bold font-mono text-white">{merchantUsers.length}</div>
          <span className="text-[10px] text-[#8A776B]">
            {ceoMerchantCount} Accounts Team full access · {staffMerchantCount} Staff ordering only
          </span>
        </div>

        <div className="bg-[#171311] border border-[#2C211B] rounded-xl p-5">
          <span className="text-[11px] font-serif uppercase tracking-wider text-[#A69385]">Active Branches</span>
          <div className="mt-2 text-2xl font-bold font-mono text-[#DE9E74]">
            {Object.keys(branchStats).length}
          </div>
          <span className="text-[10px] text-[#8A776B]">Operational distribution hubs</span>
        </div>

        <div className="bg-[#171311] border border-[#2C211B] rounded-xl p-5">
          <span className="text-[11px] font-serif uppercase tracking-wider text-[#A69385]">Branch Invoices</span>
          <div className="mt-2 text-2xl font-bold font-mono text-emerald-400">
            {invoices.filter((i) => i.branch || i.merchantId).length}
          </div>
          <span className="text-[10px] text-emerald-600">Visible to Accounts Team logins only</span>
        </div>

        <div className="bg-[#171311] border border-[#2C211B] rounded-xl p-5">
          <span className="text-[11px] font-serif uppercase tracking-wider text-[#A69385]">Dual Access Control</span>
          <div className="mt-2 text-xs font-bold text-emerald-400 flex items-center gap-1.5 mt-3">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>Accounts Team &amp; Staff Separation Active</span>
          </div>
          <span className="text-[10px] text-[#8A776B]">Staff restricted to ordering &amp; tracking</span>
        </div>
      </div>

      {/* Merchants Directory */}
      <div className="bg-[#171311] border border-[#2C211B] rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-serif font-bold text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#C98A5B]" />
              <span>Registered Branch Merchants ({filteredMerchants.length})</span>
            </h2>
            <p className="text-xs text-[#A69385]">
              Create separate Accounts Team (Full Access) and Staff (Ordering &amp; Tracking Only) logins for every partner store.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#A69385] absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search merchant or branch..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 pr-3 py-1.5 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white placeholder-[#8A776B] outline-none focus:border-[#C98A5B] w-56"
              />
            </div>

            {/* Access Level Filter */}
            <select
              value={accessFilter}
              onChange={(e) => setAccessFilter(e.target.value as 'ALL' | 'ceo' | 'staff')}
              className="px-3 py-1.5 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white outline-none focus:border-[#C98A5B]"
            >
              <option value="ALL">All Access Levels</option>
              <option value="ceo">Accounts Team · Full Access ({ceoMerchantCount})</option>
              <option value="staff">Staff · Ordering Only ({staffMerchantCount})</option>
            </select>

            {/* Branch Filter Dropdown */}
            <select
              value={selectedBranchFilter}
              onChange={(e) => setSelectedBranchFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white outline-none focus:border-[#C98A5B]"
            >
              <option value="ALL">All Branches</option>
              {Object.keys(branchStats).map((b) => (
                <option key={b} value={b}>
                  {b} ({branchStats[b]?.merchantCount || 0} merchants)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Merchants Table */}
        {filteredMerchants.length === 0 ? (
          <div className="text-center py-16 border border-dashed border-[#2C211B] rounded-xl bg-[#120F0D]">
            <Store className="w-12 h-12 text-[#8A776B]/40 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-white">No Merchants Configured</h3>
            <p className="text-xs text-[#A69385] max-w-sm mx-auto mt-1">
              Add your branch wholesale partners so they can log in via the Merchant Login button on the website.
            </p>
            <button
              onClick={() => openAddModal('ceo')}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C98A5B] hover:bg-[#B87A4D] text-[#120F0D] font-bold text-xs cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add First Merchant</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#2C211B]">
            <table className="w-full text-left text-xs text-[#EDE6DE]">
              <thead className="bg-[#221B17] text-[#A69385] uppercase text-[10px] font-serif tracking-wider border-b border-[#2C211B]">
                <tr>
                  <th className="py-3 px-4">Merchant &amp; Access Level</th>
                  <th className="py-3 px-4">Linked Customer Account</th>
                  <th className="py-3 px-4">Branch Location</th>
                  <th className="py-3 px-4">Username / Email</th>
                  <th className="py-3 px-4">Store Name</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2C211B]">
                {filteredMerchants.map((m) => {
                  const isStaffLevel = m.merchantAccessLevel === 'staff';
                  return (
                  <tr key={m.id} className="hover:bg-[#221B17]/60 transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-white">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                            isStaffLevel
                              ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                              : 'bg-[#C98A5B]/20 text-[#DE9E74] border border-[#C98A5B]/35'
                          }`}
                        >
                          {isStaffLevel ? <ShoppingBag className="w-3.5 h-3.5" /> : <Crown className="w-3.5 h-3.5" />}
                        </div>
                        <div>
                          <span>{m.name}</span>
                          <span
                            className={`block text-[10px] font-medium ${
                              isStaffLevel ? 'text-sky-300' : 'text-[#DE9E74]'
                            }`}
                          >
                            {isStaffLevel ? 'Staff · Ordering & Tracking Only' : 'Accounts Team · Full Portal Access'}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {m.customerId || m.customerName ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-950/70 text-emerald-300 border border-emerald-800/60">
                            <Building2 className="w-3 h-3 text-emerald-400" />
                            <span>{m.customerName || customers.find((c) => c.id === m.customerId)?.registeredName || 'Linked Customer'}</span>
                          </span>
                          <div className="text-[10px] text-[#8A776B] font-mono">
                            {invoices.filter((i) => (m.customerId && i.customerId === m.customerId) || (i.merchantId && i.merchantId === m.id)).length} invoices live
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-[#8A776B] italic">No customer linked</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#C98A5B]/15 text-[#DE9E74] border border-[#C98A5B]/30">
                        <MapPin className="w-3 h-3" />
                        <span>{m.branch || 'Unassigned'}</span>
                      </span>
                    </td>

                    <td className="py-3.5 px-4 font-mono text-[#A69385]">
                      <div>{m.email}</div>
                      {m.username && (
                        <div className="text-[10px] text-[#C98A5B]">User: {m.username}</div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-white">
                      {m.merchantStoreName || `${m.branch} Depot`}
                    </td>

                    <td className="py-3.5 px-4 font-mono text-[#A69385]">
                      {m.merchantPhone || '—'}
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <div className="flex flex-col items-center gap-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            m.status === 'active'
                              ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                              : 'bg-red-950 text-red-400 border border-red-800'
                          }`}
                        >
                          {m.status === 'active' ? 'Active' : 'Disabled'}
                        </span>
                        <div className="flex flex-wrap items-center justify-center gap-1">
                          {m.bypassLoginHours && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                              24/7 VIP
                            </span>
                          )}
                          {!m.bypassLoginHours && m.allowedLoginStart && m.allowedLoginEnd && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-mono">
                              {m.allowedLoginStart}–{m.allowedLoginEnd}
                            </span>
                          )}
                          {Number(m.customMoqUnits) > 0 && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#C98A5B]/20 text-[#DE9E74] border border-[#C98A5B]/30 font-mono">
                              MOQ {m.customMoqUnits}
                            </span>
                          )}
                          {(() => {
                            const holdStatus = evaluateMerchantOutstandingHold({
                              user: m,
                              users,
                              customers,
                              invoices,
                              currency: 'R',
                            });
                            if (!holdStatus.enforced) return null;
                            return (
                              <span
                                className={`text-[9px] px-1.5 py-0.5 rounded border font-mono font-bold ${
                                  holdStatus.blocked
                                    ? 'bg-red-950/90 text-red-300 border-red-700'
                                    : 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                                }`}
                                title={`Outstanding: R ${holdStatus.outstandingBalance.toLocaleString('en-ZA', { minimumFractionDigits: 2 })} / Hold Limit: R ${holdStatus.limit.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`}
                              >
                                {holdStatus.blocked
                                  ? `ON HOLD · R${Math.round(holdStatus.outstandingBalance).toLocaleString('en-ZA')} / R${Math.round(holdStatus.limit).toLocaleString('en-ZA')}`
                                  : `Hold ≥ R${Math.round(holdStatus.limit).toLocaleString('en-ZA')}`}
                              </span>
                            );
                          })()}
                          {(() => {
                            const linkedCust = findLinkedCustomerForMerchant(m, customers);
                            const summary = countActiveSpecialRates(m, linkedCust);
                            if (!summary.hasAnySpecialPricing) return null;
                            return (
                              <>
                                {summary.customRateCount > 0 && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono">
                                    {summary.customRateCount} Special {summary.customRateCount === 1 ? 'Rate' : 'Rates'}
                                  </span>
                                )}
                                {summary.discountPercent > 0 && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono">
                                    -{summary.discountPercent}% Off
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {!isStaffLevel && (
                          <button
                            onClick={() => openAddStaffForMerchant(m)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                            title="Create a separate Staff Ordering Login for this store"
                          >
                            <Users className="w-3 h-3" />
                            <span>+ Staff Login</span>
                          </button>
                        )}

                        <button
                          onClick={() => openQuickTermsModal(m)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            resolveAccountPaymentTermsDays(m, findLinkedCustomerForMerchant(m, customers)) === null
                              ? 'bg-stone-800 hover:bg-stone-700 text-stone-200 border-stone-600'
                              : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/35'
                          }`}
                          title="Quick-set invoice payment due date (days or None)"
                        >
                          <Calendar className="w-3 h-3" />
                          <span>
                            {(() => {
                              const resolved = resolveAccountPaymentTermsDays(
                                m,
                                findLinkedCustomerForMerchant(m, customers)
                              );
                              return resolved === null ? 'Due: None' : `Due: ${resolved}d`;
                            })()}
                          </span>
                        </button>

                        <button
                          onClick={() => setTargetMerchantForRates(m)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#C98A5B]/15 hover:bg-[#C98A5B] text-[#DE9E74] hover:text-[#120F0D] border border-[#C98A5B]/35 text-[11px] font-semibold transition-colors cursor-pointer"
                          title="Set Special Product Rates for this Merchant"
                        >
                          <Tag className="w-3 h-3" />
                          <span>Rates</span>
                        </button>

                        <button
                          onClick={() => {
                            setTargetUserForReset(m);
                            setNewPassword('');
                            setIsResetPasswordModalOpen(true);
                          }}
                          className="p-1.5 rounded hover:bg-[#2C211B] text-[#A69385] hover:text-[#DE9E74] cursor-pointer"
                          title="Reset Password"
                        >
                          <Key className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => openEditModal(m)}
                          className="p-1.5 rounded hover:bg-[#2C211B] text-[#A69385] hover:text-white cursor-pointer"
                          title="Edit Merchant & Branch"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => setTargetMerchantToDelete(m)}
                          className="p-1.5 rounded hover:bg-[#2C211B] text-red-400 hover:text-red-300 cursor-pointer"
                          title="Delete Merchant"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Add or Edit Merchant */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-[#1A1411] border border-[#C98A5B]/40 rounded-2xl w-full max-w-xl p-6 sm:p-8 shadow-2xl space-y-6 my-8">
            <div className="flex items-center justify-between border-b border-[#2C211B] pb-4">
              <div>
                <h3 className="text-xl font-serif font-bold text-white">
                  {editingMerchant ? 'Edit Branch Merchant' : 'Register New Branch Merchant'}
                </h3>
                <p className="text-xs text-[#A69385]">
                  Assign branch location and configure invoice access rights.
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-[#8A776B] hover:text-white text-lg font-bold p-1"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-950/80 border border-red-800 text-red-300 text-xs rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveMerchant} className="space-y-4">
              {/* Merchant Portal Access Level Selector (CEO vs Staff) */}
              <div className="p-4 rounded-xl bg-[#221B17] border border-[#C98A5B]/45 space-y-2.5">
                <label className="block text-xs font-serif font-bold uppercase tracking-wider text-[#DE9E74] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#C98A5B]" />
                  <span>Merchant Portal Access Level *</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMerchantAccessLevel('ceo');
                      setLinkedCeoUserId('');
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      merchantAccessLevel === 'ceo'
                        ? 'bg-[#C98A5B]/20 border-[#DE9E74] text-white'
                        : 'bg-[#120F0D] border-[#2C211B] text-[#A69385] hover:border-[#3A2D25]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs">
                      <Crown className={`w-4 h-4 ${merchantAccessLevel === 'ceo' ? 'text-[#DE9E74]' : 'text-[#8A776B]'}`} />
                      <span>Accounts Team Login</span>
                    </div>
                    <p className="text-[11px] text-[#A69385] mt-1 leading-snug">
                      Full access: ordering, live tracking, tax invoices, payments &amp; POPs, balances, credit notes, PODs &amp; statements.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMerchantAccessLevel('staff');
                      setAlsoCreateStaffLogin(false);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      merchantAccessLevel === 'staff'
                        ? 'bg-sky-500/15 border-sky-400 text-white'
                        : 'bg-[#120F0D] border-[#2C211B] text-[#A69385] hover:border-[#3A2D25]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs">
                      <ShoppingBag className={`w-4 h-4 ${merchantAccessLevel === 'staff' ? 'text-sky-300' : 'text-[#8A776B]'}`} />
                      <span>Staff Ordering Login</span>
                    </div>
                    <p className="text-[11px] text-[#A69385] mt-1 leading-snug">
                      Restricted access: placing wholesale orders &amp; tracking order status only. All billing hidden.
                    </p>
                  </button>
                </div>
              </div>

              {/* Link Customer Account */}
              <div className="p-4 rounded-xl bg-[#221B17] border border-[#3A2D25] space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-serif font-bold uppercase tracking-wider text-[#DE9E74] flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-[#C98A5B]" />
                    <span>Link to Customer Account</span>
                  </label>
                  <span className="text-[10px] text-emerald-400 font-mono">
                    {merchantAccessLevel === 'staff' ? 'Syncs Orders & Rates' : 'Auto-routes Invoices'}
                  </span>
                </div>
                <p className="text-[11px] text-[#A69385]">
                  {merchantAccessLevel === 'staff'
                    ? 'Link to the store customer account so staff orders use the store contract rates and appear under the store.'
                    : 'Select the Customer in your directory this merchant represents. Invoices created for this customer by admin will automatically sync to their Accounts Team portal.'}
                </p>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => handleCustomerSelect(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-[#C98A5B]"
                >
                  <option value="">-- Select Existing Customer (or leave unlinked) --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.registeredName} {c.tradingName ? `(${c.tradingName})` : ''} · Acc: {c.accountCode || 'N/A'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#A69385] mb-1">
                    Merchant Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-[#C98A5B]"
                    placeholder="e.g. Fatima Patel"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#A69385] mb-1">
                    Store / Company Trading Name
                  </label>
                  <input
                    type="text"
                    value={merchantStoreName}
                    onChange={(e) => setMerchantStoreName(e.target.value)}
                    className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-[#C98A5B]"
                    placeholder="e.g. Durban North Wholesale Depot"
                  />
                </div>
              </div>

              {/* Branch Assignment */}
              <div className="p-4 rounded-xl bg-[#221B17] border border-[#3A2D25] space-y-3">
                <label className="block text-xs font-serif font-bold uppercase tracking-wider text-[#DE9E74]">
                  Designated Branch Assignment *
                </label>
                <p className="text-[11px] text-[#A69385]">
                  Crucial: The merchant will strictly have access to view and print official invoices for their linked customer and assigned branch.
                </p>

                <select
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-[#C98A5B]"
                >
                  {PRESET_BRANCHES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                  <option value="CUSTOM">+ Enter Custom Branch Name...</option>
                </select>

                {branch === 'CUSTOM' && (
                  <input
                    type="text"
                    required
                    value={customBranch}
                    onChange={(e) => setCustomBranch(e.target.value)}
                    className="w-full px-3 py-2 bg-[#120F0D] border border-[#C98A5B] rounded-lg text-xs text-white outline-none"
                    placeholder="Enter Custom Branch Name (e.g. Durban Central - Umhlanga)"
                  />
                )}
              </div>

              {/* Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#A69385] mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-[#C98A5B]"
                    placeholder="merchent@abc.co.xa"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#A69385] mb-1">
                    Username (Optional)
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-[#C98A5B]"
                    placeholder="e.g. merchent_store"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#A69385] mb-1">
                    {editingMerchant ? 'Change Password (Leave blank to keep)' : 'Password *'}
                  </label>
                  <input
                    type="password"
                    required={!editingMerchant}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-[#C98A5B]"
                    placeholder={editingMerchant ? 'Leave blank to preserve' : 'Enter password'}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#A69385] mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    value={merchantPhone}
                    onChange={(e) => setMerchantPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-[#C98A5B]"
                    placeholder="e.g. 011 234 5678"
                  />
                </div>
              </div>

              {/* Optional: Also Create Separate Staff Ordering Login at the Same Time */}
              {!editingMerchant && merchantAccessLevel === 'ceo' && (
                <div className="p-4 rounded-xl bg-[#161B20] border border-sky-500/35 space-y-3">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoCreateStaffLogin}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAlsoCreateStaffLogin(checked);
                        if (checked && !staffEmail && email) {
                          const localPart = email.split('@')[0] || 'store';
                          const domain = email.includes('@') ? email.split('@')[1] : 'savoure.co.za';
                          setStaffEmail(`${localPart}.staff@${domain}`);
                        }
                        if (checked && !staffUsername && username) {
                          setStaffUsername(`${username}_staff`);
                        }
                        if (checked && !staffName) {
                          setStaffName(`${merchantStoreName || name || 'Store'} Ordering Staff`);
                        }
                      }}
                      className="accent-sky-400 w-4 h-4 mt-0.5 shrink-0"
                    />
                    <div>
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-sky-300" />
                        <span>Also create a separate Staff Ordering Login now</span>
                      </span>
                      <span className="block text-[11px] text-[#A69385] mt-0.5">
                        Creates a 2nd login for this store&apos;s staff restricted strictly to ordering &amp; order tracking.
                      </span>
                    </div>
                  </label>

                  {alsoCreateStaffLogin && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-sky-500/20">
                      <div>
                        <label className="block text-[11px] font-semibold text-sky-200 mb-1">
                          Staff Display Name *
                        </label>
                        <input
                          type="text"
                          required={alsoCreateStaffLogin}
                          value={staffName}
                          onChange={(e) => setStaffName(e.target.value)}
                          placeholder="e.g. Kitchen / Store Ordering Staff"
                          className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-sky-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-sky-200 mb-1">
                          Staff Login Email *
                        </label>
                        <input
                          type="email"
                          required={alsoCreateStaffLogin}
                          value={staffEmail}
                          onChange={(e) => setStaffEmail(e.target.value)}
                          placeholder="staff@store.co.za"
                          className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-sky-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-sky-200 mb-1">
                          Staff Username (Optional)
                        </label>
                        <input
                          type="text"
                          value={staffUsername}
                          onChange={(e) => setStaffUsername(e.target.value)}
                          placeholder="e.g. store_staff"
                          className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-sky-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-sky-200 mb-1">
                          Staff Password *
                        </label>
                        <input
                          type="password"
                          required={alsoCreateStaffLogin}
                          value={staffPassword}
                          onChange={(e) => setStaffPassword(e.target.value)}
                          placeholder="Separate staff password"
                          className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-sky-400"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Ordering Window & MOQ Overrides */}
              <div className="p-4 rounded-xl bg-[#221B17] border border-[#3A2D25] space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-serif font-bold uppercase tracking-wider text-[#DE9E74] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#C98A5B]" />
                    <span>Ordering Window &amp; MOQ Overrides</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-amber-300 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bypassLoginHours}
                      onChange={(e) => setBypassLoginHours(e.target.checked)}
                      className="accent-[#C98A5B] w-4 h-4"
                    />
                    <span>VIP Ordering Anytime</span>
                  </label>
                </div>
                <p className="text-[11px] text-[#A69385]">
                  Leave blank to follow the global Ordering Window &amp; MOQ policy configured in Admin ERP.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-[#A69385] mb-1">
                      Custom Open
                    </label>
                    <input
                      type="time"
                      value={allowedLoginStart}
                      disabled={bypassLoginHours}
                      onChange={(e) => setAllowedLoginStart(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white font-mono outline-none focus:border-[#C98A5B] disabled:opacity-40"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#A69385] mb-1">
                      Custom Close
                    </label>
                    <input
                      type="time"
                      value={allowedLoginEnd}
                      disabled={bypassLoginHours}
                      onChange={(e) => setAllowedLoginEnd(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white font-mono outline-none focus:border-[#C98A5B] disabled:opacity-40"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#A69385] mb-1 flex items-center gap-1">
                      <Scale className="w-3 h-3 text-[#C98A5B]" /> Custom MOQ (Packs)
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="Global"
                      value={customMoqUnits}
                      onChange={(e) => setCustomMoqUnits(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white font-mono outline-none focus:border-[#C98A5B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#A69385] mb-1">
                      Min Order Spend (R)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="10"
                      placeholder="Global"
                      value={customMinOrderValue}
                      onChange={(e) => setCustomMinOrderValue(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white font-mono outline-none focus:border-[#C98A5B]"
                    />
                  </div>
                </div>
              </div>

              {/* Outstanding Balance Order Hold Limit */}
              <div className="p-4 rounded-xl bg-rose-950/25 border border-rose-800/45 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-serif font-bold uppercase tracking-wider text-rose-200 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>Outstanding Balance Order Hold Limit (R)</span>
                  </label>
                  <span className="text-[10px] font-mono text-rose-300">
                    {Number(outstandingOrderBlockLimit) > 0
                      ? `Blocks orders ≥ R ${Number(outstandingOrderBlockLimit).toLocaleString('en-ZA')}`
                      : 'No Hold Limit'}
                  </span>
                </div>
                <p className="text-[11px] text-[#B8A598] leading-relaxed">
                  Set an unpaid balance limit for this merchant. If their outstanding invoices reach or exceed this amount, both their Accounts Team and Staff logins will be blocked from placing new orders until the balance is settled and approved. Leave blank or 0 for no hold limit.
                </p>
                <div className="flex items-center gap-2.5">
                  <div className="relative flex-1 max-w-xs">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-rose-300">
                      R
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={outstandingOrderBlockLimit}
                      onChange={(e) => setOutstandingOrderBlockLimit(e.target.value)}
                      placeholder="e.g. 5000 (blank = no limit)"
                      className="w-full pl-8 pr-3 py-2 bg-[#120F0D] border border-rose-800/50 focus:border-rose-400 rounded-lg text-xs text-white font-mono outline-none"
                    />
                  </div>
                  {Number(outstandingOrderBlockLimit) > 0 && (
                    <button
                      type="button"
                      onClick={() => setOutstandingOrderBlockLimit('')}
                      className="px-3 py-2 rounded-lg bg-[#221B17] hover:bg-[#2C211B] border border-[#3A2D25] text-[11px] text-[#EDE6DE] cursor-pointer"
                    >
                      Clear Limit
                    </button>
                  )}
                </div>
              </div>

              {/* Invoice Payment Due Date Terms */}
              <div className="p-4 rounded-xl bg-[#221B17] border border-[#3A2D25] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-serif font-bold uppercase tracking-wider text-[#DE9E74] flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#C98A5B] shrink-0" />
                    <span>Invoice Payment Due Date Terms</span>
                  </label>
                  <span className="text-[10px] font-mono text-amber-200">
                    {paymentTermsMode === 'none'
                      ? 'Shows: None'
                      : `Auto due: +${Math.max(0, Math.round(Number(paymentTermsDaysInput) || 0))} days`}
                  </span>
                </div>
                <p className="text-[11px] text-[#A69385]">
                  When an invoice is auto-generated from an order or quote for this account, the due date is set automatically. Choose <strong className="text-white">None</strong> to display <strong className="text-white">None</strong> on invoices.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentTermsMode('none');
                      setPaymentTermsDaysInput('');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      paymentTermsMode === 'none'
                        ? 'bg-[#C98A5B] text-[#120F0D] border-[#C98A5B]'
                        : 'bg-[#120F0D] text-[#EDE6DE] border-[#2C211B] hover:border-[#C98A5B]/50'
                    }`}
                  >
                    None
                  </button>
                  {[3, 7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setPaymentTermsMode('days');
                        setPaymentTermsDaysInput(String(d));
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                        paymentTermsMode === 'days' && Number(paymentTermsDaysInput) === d
                          ? 'bg-[#C98A5B] text-[#120F0D] border-[#C98A5B]'
                          : 'bg-[#120F0D] text-[#EDE6DE] border-[#2C211B] hover:border-[#C98A5B]/50'
                      }`}
                    >
                      {d} Days
                    </button>
                  ))}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={paymentTermsMode === 'days' ? paymentTermsDaysInput : ''}
                      onChange={(e) => {
                        setPaymentTermsMode('days');
                        setPaymentTermsDaysInput(e.target.value);
                      }}
                      placeholder="Custom"
                      className="w-20 px-2.5 py-1.5 bg-[#120F0D] border border-[#2C211B] focus:border-[#C98A5B] rounded-lg text-xs text-white font-mono outline-none"
                    />
                    <span className="text-[11px] text-[#A69385]">days</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A69385] mb-1">
                  Account Status
                </label>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
                    <input
                      type="radio"
                      name="status"
                      checked={status === 'active'}
                      onChange={() => setStatus('active')}
                      className="accent-[#C98A5B]"
                    />
                    <span>Active (Permit Portal Login)</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-[#A69385] cursor-pointer">
                    <input
                      type="radio"
                      name="status"
                      checked={status === 'inactive'}
                      onChange={() => setStatus('inactive')}
                      className="accent-[#C98A5B]"
                    />
                    <span>Disabled / Suspended</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#2C211B]">
                <div>
                  {editingMerchant && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsModalOpen(false);
                        setTargetMerchantForRates(editingMerchant);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#221B17] hover:bg-[#2C211B] border border-[#C98A5B]/40 text-[#DE9E74] text-xs font-semibold cursor-pointer"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span>Configure Special Rates</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs text-[#A69385] hover:text-white"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={formLoading}
                    className="px-6 py-2 rounded-lg bg-gradient-to-r from-[#C98A5B] to-[#DE9E74] text-[#120F0D] font-bold text-xs shadow-md disabled:opacity-60 cursor-pointer"
                  >
                    {formLoading
                      ? 'Saving...'
                      : editingMerchant
                      ? 'Save Changes'
                      : merchantAccessLevel === 'ceo' && alsoCreateStaffLogin
                      ? 'Create Accounts Team + Staff Logins'
                      : merchantAccessLevel === 'staff'
                      ? 'Create Staff Login'
                      : 'Create Accounts Team Login'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Merchant Modal */}
      {targetMerchantToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#1A1411] border border-red-800/60 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-serif font-bold text-white">
              Remove Merchant Login?
            </h3>
            <p className="text-xs text-[#A69385] leading-relaxed">
              Are you sure you want to remove <strong className="text-white">{targetMerchantToDelete.name}</strong> ({targetMerchantToDelete.email})? They will immediately lose access to the merchant portal.
            </p>
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#2C211B]">
              <button
                type="button"
                onClick={() => setTargetMerchantToDelete(null)}
                className="px-4 py-2 rounded-lg text-xs text-[#A69385] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteMerchant}
                className="px-5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-xs cursor-pointer"
              >
                Remove Login
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {isResetPasswordModalOpen && targetUserForReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#1A1411] border border-[#C98A5B]/40 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-serif font-bold text-white">
              Reset Password for {targetUserForReset.name}
            </h3>
            <p className="text-xs text-[#A69385]">
              Assign a new password for {targetUserForReset.merchantAccessLevel === 'staff' ? 'Staff Ordering' : 'Accounts Team Full-Access'} login ({targetUserForReset.email}).
            </p>

            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#A69385] mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-[#120F0D] border border-[#2C211B] rounded-lg text-xs text-white outline-none focus:border-[#C98A5B]"
                  placeholder="Enter new password"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#2C211B]">
                <button
                  type="button"
                  onClick={() => setIsResetPasswordModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs text-[#A69385] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#C98A5B] text-[#120F0D] font-bold text-xs cursor-pointer"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Special Merchant Rates Modal */}
      <SpecialRatesModal
        isOpen={Boolean(targetMerchantForRates)}
        onClose={() => setTargetMerchantForRates(null)}
        merchant={targetMerchantForRates}
      />

      {/* Quick Payment Due Date Terms Modal */}
      {targetMerchantForTerms && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!savingQuickTerms) setTargetMerchantForTerms(null);
          }}
        >
          <div
            className="w-full max-w-md bg-[#1A1411] border border-[#C98A5B]/40 rounded-2xl p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#2C211B] pb-4">
              <div>
                <h3 className="text-lg font-serif font-bold text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#C98A5B]" />
                  <span>Payment Due Date Terms</span>
                </h3>
                <p className="text-xs text-[#A69385] mt-1">
                  {targetMerchantForTerms.merchantStoreName || targetMerchantForTerms.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTargetMerchantForTerms(null)}
                className="text-[#8A776B] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-[#C5B7AC] leading-relaxed">
                Pick a preset or enter custom days. Auto-generated invoices for this merchant will automatically calculate the due date—or show <strong className="text-white">None</strong> when set to None.
              </p>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={savingQuickTerms}
                  onClick={() => {
                    setQuickTermsMode('none');
                    setQuickTermsDaysInput('');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    quickTermsMode === 'none'
                      ? 'bg-[#C98A5B] text-[#120F0D] border-[#C98A5B]'
                      : 'bg-[#120F0D] text-[#EDE6DE] border-[#2C211B] hover:border-[#C98A5B]/50'
                  }`}
                >
                  None
                </button>
                {[3, 7, 14, 21, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={savingQuickTerms}
                    onClick={() => {
                      setQuickTermsMode('days');
                      setQuickTermsDaysInput(String(d));
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      quickTermsMode === 'days' && Number(quickTermsDaysInput) === d
                        ? 'bg-[#C98A5B] text-[#120F0D] border-[#C98A5B]'
                        : 'bg-[#120F0D] text-[#EDE6DE] border-[#2C211B] hover:border-[#C98A5B]/50'
                    }`}
                  >
                    {d} Days
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <label className="text-xs text-[#A69385] whitespace-nowrap">Custom days:</label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={quickTermsMode === 'days' ? quickTermsDaysInput : ''}
                  onChange={(e) => {
                    setQuickTermsMode('days');
                    setQuickTermsDaysInput(e.target.value);
                  }}
                  placeholder="e.g. 5"
                  className="flex-1 px-3 py-2 bg-[#120F0D] border border-[#2C211B] focus:border-[#C98A5B] rounded-lg text-xs text-white font-mono outline-none"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#221B17] border border-[#3A2D25] text-xs flex items-center justify-between gap-2">
                <span className="text-[#A69385]">Preview on invoice issued today:</span>
                <span className="font-mono font-bold text-[#DE9E74]">
                  {(() => {
                    const today = new Date().toISOString().split('T')[0];
                    const terms =
                      quickTermsMode === 'none'
                        ? null
                        : (() => {
                            const n = Math.round(Number(quickTermsDaysInput) || 0);
                            return n <= 0 ? null : n;
                          })();
                    return computeDueDateFromTerms(today, terms);
                  })()}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#2C211B]">
              <button
                type="button"
                disabled={savingQuickTerms}
                onClick={() => setTargetMerchantForTerms(null)}
                className="px-4 py-2 rounded-lg text-xs text-[#A69385] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingQuickTerms}
                onClick={() => handleSaveQuickTerms()}
                className="px-5 py-2 rounded-lg bg-[#C98A5B] hover:bg-[#B87A4D] text-[#120F0D] font-bold text-xs cursor-pointer disabled:opacity-60"
              >
                {savingQuickTerms ? 'Saving...' : 'Save Due Terms'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
