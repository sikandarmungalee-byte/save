import React, { useState } from 'react';
import { useERP } from '../context/ERPContext';
import { Customer, CustomerBranch, CustomerDocument } from '../types/erp';
import {
  Users2,
  Plus,
  Search,
  Building,
  MapPin,
  FileText,
  Phone,
  Mail,
  ShieldCheck,
  Upload,
  Download,
  Trash2,
  Edit2,
  ChevronRight,
  X,
  FileCheck2,
  Store,
  Tag
} from 'lucide-react';
import { SpecialRatesModal } from './SpecialRatesModal';
import { generateRandomPassword } from '../utils/passwordHash';
import {
  countActiveSpecialRates,
  findLinkedMerchantsForCustomer,
  getMergedSpecialPricing,
} from '../utils/merchantPricing';

interface CustomersViewProps {
  initialOpenCreate?: boolean;
}

export const CustomersView: React.FC<CustomersViewProps> = ({ initialOpenCreate = false }) => {
  const { customers, products, company, createCustomer, updateCustomer, deleteCustomer, invoices, creditNotes, users, createUser } = useERP();

  const [search, setSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [specialRatesCustomer, setSpecialRatesCustomer] = useState<Customer | null>(null);

  const liveSelectedCustomer = selectedCustomer
    ? customers.find((c) => c.id === selectedCustomer.id) || selectedCustomer
    : null;

  // New Customer Modal
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(initialOpenCreate);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [customerForm, setCustomerForm] = useState({
    registeredName: '',
    tradingName: '',
    accountCode: '',
    registrationNumber: '',
    vatNumber: '',
    billingAddress: '',
    website: '',
    primaryEmail: '',
    primaryPhone: '',
    primaryContact: '',
    creditLimit: '',
    paymentTermsDays: '',
    notes: '',
  });

  // Branch Modal with comprehensive company details
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [branchForm, setBranchForm] = useState({
    branchName: '',
    companyName: '',
    tradingName: '',
    registrationNumber: '',
    vatNumber: '',
    billingAddress: '',
    deliveryAddress: '',
    contactPerson: '',
    phone: '',
    email: '',
    notes: '',
  });

  // Document Upload Modal
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [tempLoginNotice, setTempLoginNotice] = useState<{ label: string; username: string; tempPassword: string } | null>(null);
  const [docForm, setDocForm] = useState({
    name: '',
    type: 'VAT Certificate' as CustomerDocument['type'],
    fileSize: '450 KB',
  });

  const openCreateCustomerModal = () => {
    setEditingCustomerId(null);
    setCustomerForm({
      registeredName: '',
      tradingName: '',
      accountCode: `ACC-${String(customers.length + 1).padStart(3, '0')}`,
      registrationNumber: '',
      vatNumber: '',
      billingAddress: '',
      website: '',
      primaryEmail: '',
      primaryPhone: '',
      primaryContact: '',
      creditLimit: '',
      paymentTermsDays: '30',
      notes: '',
    });
    setIsCustomerModalOpen(true);
  };

  const openEditCustomerModal = (c: Customer) => {
    setEditingCustomerId(c.id);
    setCustomerForm({
      registeredName: c.registeredName,
      tradingName: c.tradingName,
      accountCode: c.accountCode,
      registrationNumber: c.registrationNumber,
      vatNumber: c.vatNumber,
      billingAddress: (c as any).billingAddress || '',
      website: (c as any).website || '',
      primaryEmail: c.primaryEmail,
      primaryPhone: c.primaryPhone,
      primaryContact: c.primaryContact,
      creditLimit: c.creditLimit ? String(c.creditLimit) : '',
      paymentTermsDays:
        c.paymentTermsDays !== undefined && c.paymentTermsDays !== null
          ? String(c.paymentTermsDays)
          : '',
      notes: c.notes || '',
    });
    setIsCustomerModalOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerForm.registeredName) return;
    const rawTerms = customerForm.paymentTermsDays.trim();
    const resolvedTermsDays =
      rawTerms === '' ? 0 : Math.max(0, Math.round(Number(rawTerms) || 0));

    if (editingCustomerId) {
      const updated = await updateCustomer(editingCustomerId, {
        registeredName: customerForm.registeredName,
        tradingName: customerForm.tradingName || customerForm.registeredName,
        accountCode: customerForm.accountCode,
        registrationNumber: customerForm.registrationNumber,
        vatNumber: customerForm.vatNumber,
        billingAddress: customerForm.billingAddress,
        website: customerForm.website,
        primaryEmail: customerForm.primaryEmail,
        primaryPhone: customerForm.primaryPhone,
        primaryContact: customerForm.primaryContact,
        creditLimit: parseFloat(customerForm.creditLimit) || 0,
        paymentTermsDays: resolvedTermsDays,
        notes: customerForm.notes,
      } as any);
      if (selectedCustomer?.id === editingCustomerId) {
        setSelectedCustomer(updated);
      }
    } else {
      const created = await createCustomer({
        registeredName: customerForm.registeredName,
        tradingName: customerForm.tradingName || customerForm.registeredName,
        accountCode: customerForm.accountCode,
        registrationNumber: customerForm.registrationNumber,
        vatNumber: customerForm.vatNumber,
        primaryEmail: customerForm.primaryEmail,
        primaryPhone: customerForm.primaryPhone,
        primaryContact: customerForm.primaryContact,
        creditLimit: parseFloat(customerForm.creditLimit) || 0,
        paymentTermsDays: resolvedTermsDays,
        notes: customerForm.notes,
        branches: [],
        documents: [],
      } as any);
      setSelectedCustomer(created);
    }
    setIsCustomerModalOpen(false);
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || !branchForm.branchName) return;

    const newBranch: CustomerBranch = {
      id: 'br_' + Date.now(),
      branchName: branchForm.branchName,
      companyName: branchForm.companyName || selectedCustomer.registeredName,
      tradingName: branchForm.tradingName || selectedCustomer.tradingName,
      registrationNumber: branchForm.registrationNumber || selectedCustomer.registrationNumber,
      vatNumber: branchForm.vatNumber || selectedCustomer.vatNumber,
      billingAddress: branchForm.billingAddress || '',
      deliveryAddress: branchForm.deliveryAddress,
      contactPerson: branchForm.contactPerson,
      phone: branchForm.phone,
      email: branchForm.email,
      notes: branchForm.notes,
    };

    const nextBranches = [...(selectedCustomer.branches || []), newBranch];
    const updated = await updateCustomer(selectedCustomer.id, { branches: nextBranches });
    setSelectedCustomer(updated);
    setIsBranchModalOpen(false);
    setBranchForm({
      branchName: '',
      companyName: '',
      tradingName: '',
      registrationNumber: '',
      vatNumber: '',
      billingAddress: '',
      deliveryAddress: '',
      contactPerson: '',
      phone: '',
      email: '',
      notes: '',
    });
  };

  const handleDeleteBranch = async (branchId: string) => {
    if (!selectedCustomer) return;
    const nextBranches = selectedCustomer.branches.filter((b) => b.id !== branchId);
    const updated = await updateCustomer(selectedCustomer.id, { branches: nextBranches });
    setSelectedCustomer(updated);
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || !docForm.name) return;

    const newDoc: CustomerDocument = {
      id: 'doc_' + Date.now(),
      name: docForm.name,
      type: docForm.type,
      uploadDate: new Date().toISOString(),
      fileSize: docForm.fileSize || '380 KB',
    };

    const nextDocs = [...(selectedCustomer.documents || []), newDoc];
    const updated = await updateCustomer(selectedCustomer.id, { documents: nextDocs });
    setSelectedCustomer(updated);
    setIsDocModalOpen(false);
    setDocForm({ name: '', type: 'VAT Certificate', fileSize: '450 KB' });
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!selectedCustomer) return;
    const nextDocs = selectedCustomer.documents.filter((d) => d.id !== docId);
    const updated = await updateCustomer(selectedCustomer.id, { documents: nextDocs });
    setSelectedCustomer(updated);
  };

  const filteredCustomers = customers.filter((c) => {
    const term = search.toLowerCase();
    return (
      c.registeredName.toLowerCase().includes(term) ||
      c.tradingName.toLowerCase().includes(term) ||
      c.accountCode.toLowerCase().includes(term) ||
      c.vatNumber.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#DE9E74]">
                Client Accounts & Branches
              </span>
              <span className="text-neutral-600">·</span>
              <span className="text-xs text-neutral-400 font-mono tabular-nums">{customers.length} Corporate Clients</span>
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight">
              Customer & Multi-Branch Directory
            </h1>
            <p className="text-xs text-neutral-400 mt-1 max-w-2xl">
              Maintain legal and trading identities for retail supermarket chains, franchise branches, VAT records, credit limits, and secure compliance document vaults.
            </p>
          </div>

          <button
            onClick={openCreateCustomerModal}
            className="px-4 py-2 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-neutral-950 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 shadow-xs shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Corporate Customer</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by registered name, trading name, VAT #, code..."
          className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-900 border border-neutral-800 rounded-lg text-white placeholder-neutral-500 focus:outline-hidden focus:border-[#C98A5B]"
        />
      </div>

      {/* Main Customers Grid & Drill-Down Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Customers List */}
        <div className="lg:col-span-1 space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 px-1">
            Accounts ({filteredCustomers.length})
          </div>

          <div className="space-y-2 max-h-[700px] overflow-y-auto pr-1">
            {filteredCustomers.map((c) => {
              const isSelected = selectedCustomer?.id === c.id;
              const customerInvoices = invoices.filter((i) => i.customerId === c.id);
              const totalBilled = customerInvoices.reduce((acc, i) => acc + i.grandTotal, 0);
              const balanceDue = customerInvoices.reduce((acc, i) => acc + i.balanceDue, 0);

              return (
                <div
                  key={c.id}
                  onClick={() => setSelectedCustomer(c)}
                  className={`p-4 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[#C98A5B]/10 border-[#C98A5B]/40 shadow-xs'
                      : 'bg-neutral-900 border-neutral-800 hover:bg-neutral-800/60'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-bold text-white text-xs leading-tight">
                        {c.registeredName}
                      </div>
                      {c.tradingName !== c.registeredName && (
                        <div className="text-[11px] text-[#DE9E74] font-medium">
                          Trade: {c.tradingName}
                        </div>
                      )}
                    </div>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 border border-neutral-700">
                      {c.accountCode}
                    </span>
                  </div>

                  <div className="mt-2 text-[11px] text-neutral-400 space-y-0.5">
                    <div className="flex items-center gap-1 font-mono">
                      <span>VAT:</span>
                      <span className="text-neutral-300">{c.vatNumber || 'Not provided'}</span>
                    </div>
                    <div>
                      <span>Branches:</span>{' '}
                      <span className="text-neutral-200 font-medium">{c.branches?.length || 0} locations</span>
                    </div>
                    {(() => {
                      const linkedMerch = findLinkedMerchantsForCustomer(c, users)[0] || null;
                      const summary = countActiveSpecialRates(linkedMerch, c);
                      if (!summary.hasAnySpecialPricing) return null;
                      return (
                        <div className="pt-1 flex flex-wrap gap-1">
                          {summary.customRateCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-800/70 text-emerald-300 text-[10px] font-mono font-semibold">
                              <Tag className="w-2.5 h-2.5" />
                              {summary.customRateCount} Special {summary.customRateCount === 1 ? 'Rate' : 'Rates'}
                            </span>
                          )}
                          {summary.discountPercent > 0 && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-800/70 text-amber-300 text-[10px] font-mono font-semibold">
                              -{summary.discountPercent}% Portal Disc
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="mt-3 pt-2 border-t border-neutral-800/80 flex items-center justify-between text-[11px]">
                    <span className="text-neutral-500">Unsettled:</span>
                    <span className={`font-mono font-bold ${balanceDue > 0 ? 'text-[#DE9E74]' : 'text-emerald-400'}`}>
                      {company.currency} {balanceDue.toFixed(2)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Customer Details, Branches & Document Vault */}
        <div className="lg:col-span-2">
          {selectedCustomer ? (
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-6">
              {/* Customer Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-4 border-b border-neutral-800 gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white tracking-tight">
                      {selectedCustomer.registeredName}
                    </h2>
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#C98A5B]/20 text-[#F3D2BF] font-semibold">
                      {selectedCustomer.accountCode}
                    </span>
                  </div>
                  <div className="text-xs text-neutral-400 mt-0.5">
                    Trading Name: <span className="text-white font-medium">{selectedCustomer.tradingName}</span>
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1 font-mono space-x-3">
                    <span>Reg No: {selectedCustomer.registrationNumber || 'N/A'}</span>
                    <span>·</span>
                    <span>SARS VAT: {selectedCustomer.vatNumber || 'VAT 0'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => openEditCustomerModal(selectedCustomer)}
                    className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition-colors flex items-center gap-1 text-xs"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit Profile</span>
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(`Delete customer ${selectedCustomer.registeredName}?`)) {
                        deleteCustomer(selectedCustomer.id);
                        setSelectedCustomer(null);
                      }
                    }}
                    className="p-1.5 rounded-lg bg-neutral-800 hover:bg-red-950/80 text-neutral-400 hover:text-red-300 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Merchant Portal Access Status & Quick Provisioning */}
              {(() => {
                const linkedMerchants = users.filter(
                  (u) =>
                    u.role === 'merchant' &&
                    (u.customerId === selectedCustomer.id ||
                      (u.customerName && u.customerName.toLowerCase() === selectedCustomer.registeredName.toLowerCase()) ||
                      (u.merchantStoreName && u.merchantStoreName.toLowerCase() === selectedCustomer.tradingName.toLowerCase()))
                );
                const linkedCeo = linkedMerchants.find((u) => u.merchantAccessLevel !== 'staff');
                const linkedStaff = linkedMerchants.find((u) => u.merchantAccessLevel === 'staff');

                return (
                  <div className="p-3.5 rounded-xl bg-[#221B17] border border-[#3A2D25] flex flex-col gap-3 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-start gap-2.5">
                        <Store className="w-4 h-4 text-[#C98A5B] shrink-0 mt-0.5" />
                        <div className="space-y-1.5">
                          <span className="font-semibold text-white block">Merchant Portal Logins</span>
                          <div className="flex flex-wrap items-center gap-2">
                            {linkedCeo ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 font-mono text-[11px] border border-emerald-800">
                                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                                <span>Accounts Team: {linkedCeo.username || linkedCeo.email}</span>
                              </span>
                            ) : (
                              <span className="text-neutral-400 italic">No Accounts Team login</span>
                            )}
                            {linkedStaff ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-sky-950 text-sky-300 font-mono text-[11px] border border-sky-800">
                                <ShieldCheck className="w-3 h-3 text-sky-400" />
                                <span>Staff: {linkedStaff.username || linkedStaff.email}</span>
                              </span>
                            ) : (
                              <span className="text-neutral-400 italic">No Staff ordering login</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!linkedCeo && (
                          <button
                            onClick={async () => {
                              const username = (selectedCustomer.accountCode || selectedCustomer.registeredName).toLowerCase().replace(/[^a-z0-9]/g, '');
                              const email = selectedCustomer.primaryEmail || `${username}@savoure.co.za`;
                              const tempPassword = generateRandomPassword();
                              await createUser({
                                name: selectedCustomer.primaryContact || selectedCustomer.registeredName,
                                email: email.toLowerCase(),
                                username,
                                password: tempPassword,
                                role: 'merchant',
                                merchantAccessLevel: 'ceo',
                                customerId: selectedCustomer.id,
                                customerName: selectedCustomer.registeredName,
                                merchantStoreName: selectedCustomer.tradingName || selectedCustomer.registeredName,
                                branch: selectedCustomer.branches?.[0]?.branchName || 'Durban Central',
                                specialRates: liveSelectedCustomer?.specialRates,
                                specialDiscountPercent: liveSelectedCustomer?.specialDiscountPercent,
                                status: 'active',
                                permissions: {
                                  manageUsers: false,
                                  invoices: true,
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
                              setTempLoginNotice({
                                label: 'Accounts Team',
                                username: username || email.toLowerCase(),
                                tempPassword,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C98A5B] hover:bg-[#B87A4D] text-[#120F0D] font-bold text-xs shadow-xs transition-colors cursor-pointer"
                          >
                            <Store className="w-3.5 h-3.5" />
                            <span>Enable Accounts Team Login</span>
                          </button>
                        )}
                        {!linkedStaff && (
                          <button
                            onClick={async () => {
                              const baseSlug = (selectedCustomer.accountCode || selectedCustomer.registeredName).toLowerCase().replace(/[^a-z0-9]/g, '');
                              const staffUsernameVal = `${baseSlug}_staff`;
                              const domain = selectedCustomer.primaryEmail?.includes('@')
                                ? selectedCustomer.primaryEmail.split('@')[1]
                                : 'savoure.co.za';
                              const staffEmailVal = `${baseSlug}.staff@${domain}`;
                              const tempPassword = generateRandomPassword();
                              await createUser({
                                name: `${selectedCustomer.tradingName || selectedCustomer.registeredName} Ordering Staff`,
                                email: staffEmailVal.toLowerCase(),
                                username: staffUsernameVal,
                                password: tempPassword,
                                role: 'merchant',
                                merchantAccessLevel: 'staff',
                                linkedCeoUserId: linkedCeo?.id,
                                customerId: selectedCustomer.id,
                                customerName: selectedCustomer.registeredName,
                                merchantStoreName: selectedCustomer.tradingName || selectedCustomer.registeredName,
                                branch: selectedCustomer.branches?.[0]?.branchName || 'Durban Central',
                                specialRates: liveSelectedCustomer?.specialRates,
                                specialDiscountPercent: liveSelectedCustomer?.specialDiscountPercent,
                                status: 'active',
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
                              setTempLoginNotice({
                                label: 'Staff Ordering',
                                username: staffUsernameVal || staffEmailVal.toLowerCase(),
                                tempPassword,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-bold text-xs transition-colors cursor-pointer"
                          >
                            <Store className="w-3.5 h-3.5" />
                            <span>Enable Staff Login</span>
                          </button>
                        )}
                      </div>
                    </div>
                    {tempLoginNotice && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-950/70 border border-emerald-700/60 text-emerald-200">
                        <span>
                          <strong>{tempLoginNotice.label}</strong> login created for{' '}
                          <span className="font-mono">{tempLoginNotice.username}</span>. Temporary password:{' '}
                          <span className="font-mono font-bold text-white">{tempLoginNotice.tempPassword}</span>{' '}
                          (share securely and change on first login).
                        </span>
                        <button
                          type="button"
                          onClick={() => setTempLoginNotice(null)}
                          className="text-emerald-300 hover:text-white cursor-pointer"
                          aria-label="Dismiss temporary password notice"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Special Merchant Rates Panel */}
              {liveSelectedCustomer && (() => {
                const linkedMerch = findLinkedMerchantsForCustomer(liveSelectedCustomer, users)[0] || null;
                const merged = getMergedSpecialPricing(linkedMerch, liveSelectedCustomer);
                const entries = Object.entries(merged.specialRates);
                const hasSpecial = entries.length > 0 || merged.specialDiscountPercent > 0;

                return (
                  <div className="p-3.5 rounded-xl bg-[#1E1713] border border-[#C98A5B]/35 space-y-2.5 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5">
                        <Tag className="w-4 h-4 text-[#DE9E74] shrink-0" />
                        <div>
                          <div className="font-semibold text-white flex items-center gap-2 flex-wrap">
                            <span>Special Merchant Rates</span>
                            {entries.length > 0 && (
                              <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono text-[10px]">
                                {entries.length} Custom {entries.length === 1 ? 'Product Rate' : 'Product Rates'}
                              </span>
                            )}
                            {merged.specialDiscountPercent > 0 && (
                              <span className="px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 font-mono text-[10px]">
                                {merged.specialDiscountPercent}% Blanket Discount
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-neutral-400">
                            {hasSpecial
                              ? 'Active custom pricing automatically displayed inside this customer’s Merchant Portal.'
                              : 'Using standard catalog pricing. Configure per-product rates or a percentage discount for this customer.'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSpecialRatesCustomer(liveSelectedCustomer)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs shadow-xs transition-colors shrink-0 cursor-pointer"
                      >
                        <Tag className="w-3.5 h-3.5" />
                        <span>{hasSpecial ? 'Edit Special Rates' : 'Set Special Rates'}</span>
                      </button>
                    </div>

                    {entries.length > 0 && (
                      <div className="pt-2 border-t border-[#3A2D25] flex flex-wrap gap-1.5">
                        {entries.slice(0, 6).map(([key, price]) => {
                          const [prodId, sizeId] = key.includes('___') ? key.split('___') : [key, ''];
                          const prod = (products || []).find((p) => p.id === prodId);
                          const size = sizeId ? prod?.sizes?.find((s) => s.id === sizeId) : undefined;
                          const label = prod
                            ? `${prod.name}${size ? ` (${size.shortName || size.name})` : ''}`
                            : key;
                          return (
                            <span
                              key={key}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-neutral-900 border border-neutral-700 text-[11px] text-neutral-200"
                            >
                              <span className="truncate max-w-[180px]">{label}</span>
                              <span className="font-mono font-bold text-emerald-400">
                                {company.currency} {Number(price).toFixed(2)}
                              </span>
                            </span>
                          );
                        })}
                        {entries.length > 6 && (
                          <span className="inline-flex items-center px-2 py-1 rounded-md bg-neutral-900/70 text-[11px] text-neutral-400 font-mono">
                            +{entries.length - 6} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Contact & Credit Terms Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-neutral-950/50 rounded-lg border border-neutral-800 text-xs">
                <div>
                  <span className="text-neutral-500 block text-[10px] uppercase font-mono">Primary Contact</span>
                  <span className="text-white font-medium">{selectedCustomer.primaryContact || 'Not specified'}</span>
                  <div className="text-neutral-400 text-[11px]">{selectedCustomer.primaryPhone}</div>
                  <div className="text-neutral-400 text-[11px]">{selectedCustomer.primaryEmail}</div>
                </div>

                <div>
                  <span className="text-neutral-500 block text-[10px] uppercase font-mono">Approved Credit Limit</span>
                  <span className="text-white font-bold font-mono text-sm">
                    {company.currency} {selectedCustomer.creditLimit.toLocaleString('en-ZA')}
                  </span>
                  <div className="text-neutral-400 text-[11px]">Strict verification standard</div>
                </div>

                <div>
                  <span className="text-neutral-500 block text-[10px] uppercase font-mono">Payment Terms</span>
                  <span className="text-[#DE9E74] font-bold font-mono text-sm">
                    {!selectedCustomer.paymentTermsDays || selectedCustomer.paymentTermsDays <= 0
                      ? 'None'
                      : `${selectedCustomer.paymentTermsDays} ${selectedCustomer.paymentTermsDays === 1 ? 'Day' : 'Days'}`}
                  </span>
                  <div className="text-neutral-400 text-[11px]">
                    {!selectedCustomer.paymentTermsDays || selectedCustomer.paymentTermsDays <= 0
                      ? 'No due date on invoices'
                      : 'From invoice issue date'}
                  </div>
                </div>
              </div>

              {/* Linked Account Balance, Invoices & Credit Notes Summary */}
              {(() => {
                const custInvoices = (invoices || []).filter(
                  (inv) =>
                    inv.customerId === selectedCustomer.id ||
                    inv.customerName.toLowerCase() === selectedCustomer.registeredName.toLowerCase()
                );
                const custCredits = (creditNotes || []).filter(
                  (cn) =>
                    cn.status !== 'Voided' &&
                    (cn.customerId === selectedCustomer.id ||
                      cn.customerName.toLowerCase() === selectedCustomer.registeredName.toLowerCase())
                );
                const totalBilled = custInvoices.reduce((acc, i) => acc + (Number(i.grandTotal) || 0), 0);
                const totalCredited = custCredits.reduce((acc, c) => acc + (Number(c.grandTotal) || 0), 0);
                const totalBalance = custInvoices.reduce((acc, i) => acc + (Number(i.balanceDue) || 0), 0);

                return (
                  <div className="p-4 bg-neutral-950/60 rounded-lg border border-neutral-800 space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <span className="text-neutral-500 block text-[10px] uppercase font-mono">Total Billed ({custInvoices.length})</span>
                        <span className="text-white font-bold font-mono text-sm tabular-nums">
                          {company.currency} {totalBilled.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-500 block text-[10px] uppercase font-mono">Credits & Refunds ({custCredits.length})</span>
                        <span className="text-rose-400 font-bold font-mono text-sm tabular-nums">
                          -{company.currency} {totalCredited.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-500 block text-[10px] uppercase font-mono">Net Balance Due</span>
                        <span className="text-[#DE9E74] font-bold font-mono text-sm tabular-nums">
                          {company.currency} {totalBalance.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>

                    {custCredits.length > 0 && (
                      <div className="pt-2.5 border-t border-neutral-800 space-y-1.5">
                        <div className="text-[10px] uppercase font-mono text-neutral-400">
                          Recent Linked Credit Notes & Refunds
                        </div>
                        {custCredits.slice(0, 4).map((cn) => (
                          <div key={cn.id} className="flex items-center justify-between text-[11px] bg-neutral-900/70 px-2.5 py-1.5 rounded border border-neutral-800">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-[#DE9E74]">{cn.creditNoteNumber}</span>
                              <span className="text-neutral-400">{cn.issueDate}</span>
                              <span className="text-neutral-500">· {cn.reason}</span>
                              {cn.invoiceNumber && (
                                <span className="font-mono text-neutral-400">({cn.invoiceNumber})</span>
                              )}
                            </div>
                            <span className="font-mono font-bold text-rose-400 tabular-nums">
                              -{company.currency} {cn.grandTotal.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Multi-Branch Hierarchy */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#DE9E74]">
                      Store Outlets & Delivery Bays ({selectedCustomer.branches?.length || 0})
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      Individual store outlets, destination ramps, and branch receiving managers.
                    </p>
                  </div>
                  <button
                    onClick={() => setIsBranchModalOpen(true)}
                    className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-[#DE9E74] text-xs font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Branch</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {(selectedCustomer.branches || []).length === 0 ? (
                    <div className="p-4 rounded-lg bg-neutral-950/40 border border-neutral-800 text-center text-xs text-neutral-500">
                      No shipping branches added yet. Invoices will default to head office.
                    </div>
                  ) : (
                    selectedCustomer.branches.map((b) => (
                      <div
                        key={b.id}
                        className="p-3 rounded-lg bg-neutral-800/40 border border-neutral-800 flex items-start justify-between text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="font-semibold text-white flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#DE9E74] shrink-0" />
                            <span>{b.branchName}</span>
                            {b.companyName && b.companyName !== selectedCustomer.registeredName && (
                              <span className="text-[10px] text-neutral-400 font-normal">
                                ({b.companyName})
                              </span>
                            )}
                          </div>
                          {b.vatNumber && (
                            <div className="text-[10px] text-[#DE9E74] pl-5 font-mono">
                              Branch VAT: {b.vatNumber} {b.registrationNumber ? `· Reg: ${b.registrationNumber}` : ''}
                            </div>
                          )}
                          <div className="text-neutral-400 text-[11px] pl-5">{b.deliveryAddress}</div>
                          <div className="text-neutral-500 text-[10px] pl-5">
                            Contact: {b.contactPerson} · Tel: {b.phone}
                          </div>
                          {b.notes && (
                            <div className="text-[#F3D2BF]/80 text-[10px] pl-5 italic">
                              Instructions: {b.notes}
                            </div>
                          )}
                        </div>

                        <button
                          onClick={() => handleDeleteBranch(b.id)}
                          className="text-neutral-500 hover:text-red-400 p-1"
                          title="Remove branch"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Document Attachment Vault */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#DE9E74]">
                      Compliance Document Vault ({selectedCustomer.documents?.length || 0})
                    </h3>
                    <p className="text-[11px] text-neutral-400">
                      SARS VAT notices, signed credit agreements, HACCP and B-BBEE affidavits.
                    </p>
                  </div>
                  <button
                    onClick={() => setIsDocModalOpen(true)}
                    className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-[#DE9E74] text-xs font-medium flex items-center gap-1"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Document</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(selectedCustomer.documents || []).length === 0 ? (
                    <div className="col-span-2 p-4 rounded-lg bg-neutral-950/40 border border-neutral-800 text-center text-xs text-neutral-500">
                      No compliance documents attached. Upload signed SLAs or VAT certificates above.
                    </div>
                  ) : (
                    selectedCustomer.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="p-3 rounded-lg bg-neutral-800/40 border border-neutral-800 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileCheck2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div className="truncate">
                            <div className="font-semibold text-white truncate">{doc.name}</div>
                            <div className="text-[10px] text-neutral-400">
                              {doc.type} · <span className="font-mono">{doc.fileSize}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => alert(`Opening simulated attachment preview: ${doc.name}`)}
                            className="p-1 rounded text-neutral-400 hover:text-white"
                            title="Preview / Download"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteDoc(doc.id)}
                            className="p-1 rounded text-neutral-400 hover:text-red-400"
                            title="Delete Document"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-12 text-center text-neutral-500">
              <Users2 className="w-10 h-10 mx-auto mb-3 text-neutral-600" />
              <div className="font-bold text-white text-sm mb-1">Select a Customer Account</div>
              <div className="text-xs text-neutral-400 max-w-sm mx-auto">
                Click any corporate customer from the directory list on the left to inspect branch destinations and compliance documents.
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Customer Create / Edit Modal */}
      {isCustomerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-xl p-6 shadow-2xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800 mb-4">
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  {editingCustomerId ? 'Edit Customer Profile' : 'Register Corporate Customer'}
                </h3>
                <p className="text-xs text-neutral-400">Master client profile, corporate tax codes, and credit terms.</p>
              </div>
              <button
                onClick={() => setIsCustomerModalOpen(false)}
                className="p-1 rounded text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Registered Legal Entity Name <span className="text-[#C98A5B]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={customerForm.registeredName}
                    onChange={(e) => setCustomerForm({ ...customerForm, registeredName: e.target.value })}
                    placeholder="e.g. The SPAR Group Limited"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Trading Name (Trade As)
                  </label>
                  <input
                    type="text"
                    value={customerForm.tradingName}
                    onChange={(e) => setCustomerForm({ ...customerForm, tradingName: e.target.value })}
                    placeholder="e.g. SPAR Supermarket Distribution"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">Account Code</label>
                  <input
                    type="text"
                    value={customerForm.accountCode}
                    onChange={(e) => setCustomerForm({ ...customerForm, accountCode: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">Company Reg Number</label>
                  <input
                    type="text"
                    value={customerForm.registrationNumber}
                    onChange={(e) => setCustomerForm({ ...customerForm, registrationNumber: e.target.value })}
                    placeholder="e.g. 1967/001572/06"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">SARS VAT Number</label>
                  <input
                    type="text"
                    value={customerForm.vatNumber}
                    onChange={(e) => setCustomerForm({ ...customerForm, vatNumber: e.target.value })}
                    placeholder="e.g. 4010103445"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={customerForm.primaryContact}
                    onChange={(e) => setCustomerForm({ ...customerForm, primaryContact: e.target.value })}
                    placeholder="Buyer / Manager name"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">Email</label>
                  <input
                    type="email"
                    value={customerForm.primaryEmail}
                    onChange={(e) => setCustomerForm({ ...customerForm, primaryEmail: e.target.value })}
                    placeholder="accounts@client.co.za"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">Phone</label>
                  <input
                    type="text"
                    value={customerForm.primaryPhone}
                    onChange={(e) => setCustomerForm({ ...customerForm, primaryPhone: e.target.value })}
                    placeholder="+27 11 000 0000"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Company Registered Head Office / Billing Address
                  </label>
                  <input
                    type="text"
                    value={customerForm.billingAddress}
                    onChange={(e) => setCustomerForm({ ...customerForm, billingAddress: e.target.value })}
                    placeholder="Registered street address, City, Postal Code"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Company Website
                  </label>
                  <input
                    type="text"
                    value={customerForm.website}
                    onChange={(e) => setCustomerForm({ ...customerForm, website: e.target.value })}
                    placeholder="e.g. https://www.client.co.za"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Credit Limit ({company.currency})
                  </label>
                  <input
                    type="number"
                    value={customerForm.creditLimit}
                    onChange={(e) => setCustomerForm({ ...customerForm, creditLimit: e.target.value })}
                    placeholder="e.g. 50000"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white font-mono placeholder-neutral-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-neutral-300">
                      Payment Terms (Days)
                    </label>
                    <button
                      type="button"
                      onClick={() => setCustomerForm({ ...customerForm, paymentTermsDays: '0' })}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-semibold cursor-pointer transition-colors ${
                        customerForm.paymentTermsDays === '0' || customerForm.paymentTermsDays.trim() === ''
                          ? 'bg-[#C98A5B] text-neutral-950'
                          : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
                      }`}
                    >
                      None
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={customerForm.paymentTermsDays}
                    onChange={(e) => setCustomerForm({ ...customerForm, paymentTermsDays: e.target.value })}
                    placeholder="0 = None, or e.g. 3, 7, 30"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white font-mono placeholder-neutral-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-neutral-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCustomerModalOpen(false)}
                  className="px-3.5 py-1.5 text-xs text-neutral-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-neutral-950 font-semibold text-xs transition-colors"
                >
                  Save Customer Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Branch Modal */}
      {isBranchModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto overscroll-contain">
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto overscroll-contain bg-neutral-900 border border-neutral-800 rounded-xl p-6 shadow-2xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800 mb-4">
              <h3 className="text-base font-bold text-white tracking-tight">Add Delivery Branch Outlet</h3>
              <button
                onClick={() => setIsBranchModalOpen(false)}
                className="p-1 rounded text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddBranch} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">
                  Branch / Outlet Name <span className="text-[#C98A5B]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={branchForm.branchName}
                  onChange={(e) => setBranchForm({ ...branchForm, branchName: e.target.value })}
                  placeholder="e.g. SPAR Sunward Park (Boksburg)"
                  className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                />
              </div>

              {/* Company Details for Branch / Outlet */}
              <div className="p-3 rounded-lg bg-neutral-950/50 border border-neutral-800 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#DE9E74]">
                  Branch Company & Tax Details (Optional / Franchise)
                </div>
                
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-300 mb-1">Company / Entity Name</label>
                    <input
                      type="text"
                      value={branchForm.companyName}
                      onChange={(e) => setBranchForm({ ...branchForm, companyName: e.target.value })}
                      placeholder={selectedCustomer?.registeredName || "Legal company name"}
                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-300 mb-1">Branch VAT Number</label>
                    <input
                      type="text"
                      value={branchForm.vatNumber}
                      onChange={(e) => setBranchForm({ ...branchForm, vatNumber: e.target.value })}
                      placeholder="SARS VAT number"
                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-800 border border-neutral-700 rounded text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-300 mb-1">Reg Number</label>
                    <input
                      type="text"
                      value={branchForm.registrationNumber}
                      onChange={(e) => setBranchForm({ ...branchForm, registrationNumber: e.target.value })}
                      placeholder="CIPC Reg number"
                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-800 border border-neutral-700 rounded text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-300 mb-1">Branch Billing Address</label>
                    <input
                      type="text"
                      value={branchForm.billingAddress}
                      onChange={(e) => setBranchForm({ ...branchForm, billingAddress: e.target.value })}
                      placeholder="Billing street address"
                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">
                  Street Delivery Address <span className="text-[#C98A5B]">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={branchForm.deliveryAddress}
                  onChange={(e) => setBranchForm({ ...branchForm, deliveryAddress: e.target.value })}
                  placeholder="Delivery receiving bay street address..."
                  className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">Bay Manager</label>
                  <input
                    type="text"
                    value={branchForm.contactPerson}
                    onChange={(e) => setBranchForm({ ...branchForm, contactPerson: e.target.value })}
                    placeholder="Name"
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">Phone</label>
                  <input
                    type="text"
                    value={branchForm.phone}
                    onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })}
                    placeholder="+27..."
                    className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">
                  Driver Instructions / Dock Window
                </label>
                <input
                  type="text"
                  value={branchForm.notes}
                  onChange={(e) => setBranchForm({ ...branchForm, notes: e.target.value })}
                  placeholder="e.g. Receiving open 06:00 - 08:00 AM only."
                  className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                />
              </div>

              <div className="pt-3 border-t border-neutral-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsBranchModalOpen(false)}
                  className="px-3.5 py-1.5 text-xs text-neutral-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-neutral-950 font-semibold text-xs transition-colors"
                >
                  Add Branch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload Doc Modal */}
      {isDocModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto overscroll-contain">
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto overscroll-contain bg-neutral-900 border border-neutral-800 rounded-xl p-6 shadow-2xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800 mb-4">
              <h3 className="text-base font-bold text-white tracking-tight">Upload Compliance Document</h3>
              <button
                onClick={() => setIsDocModalOpen(false)}
                className="p-1 rounded text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUploadDoc} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">Document File Name</label>
                <input
                  type="text"
                  required
                  value={docForm.name}
                  onChange={(e) => setDocForm({ ...docForm, name: e.target.value })}
                  placeholder="e.g. SPAR_Signed_Credit_Agreement_2026.pdf"
                  className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">Document Category</label>
                <select
                  value={docForm.type}
                  onChange={(e) => setDocForm({ ...docForm, type: e.target.value as any })}
                  className="w-full px-3 py-2 text-xs bg-neutral-800 border border-neutral-700 rounded text-white"
                >
                  <option value="VAT Certificate">SARS VAT Certificate</option>
                  <option value="Credit Application">Credit Application Form</option>
                  <option value="Tax Clearance">SARS Tax Clearance PIN</option>
                  <option value="Signed SLA / Contract">Signed SLA / Supply Contract</option>
                  <option value="B-BBEE Certificate">B-BBEE Verification Certificate</option>
                  <option value="Other">Other Regulatory Record</option>
                </select>
              </div>

              <div className="p-4 border-2 border-dashed border-neutral-700 rounded-lg text-center bg-neutral-950/40">
                <Upload className="w-6 h-6 text-neutral-500 mx-auto mb-1" />
                <div className="text-xs text-neutral-300 font-medium">Compliance Document Attached</div>
                <div className="text-[10px] text-neutral-500 font-mono">Simulated PDF upload · Ready to store in vault</div>
              </div>

              <div className="pt-3 border-t border-neutral-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsDocModalOpen(false)}
                  className="px-3.5 py-1.5 text-xs text-neutral-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold text-xs transition-colors"
                >
                  Save to Vault
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Special Merchant Rates Modal */}
      <SpecialRatesModal
        isOpen={Boolean(specialRatesCustomer)}
        onClose={() => setSpecialRatesCustomer(null)}
        customer={specialRatesCustomer}
        onSaved={({ specialRates, specialDiscountPercent }) => {
          if (selectedCustomer && specialRatesCustomer && selectedCustomer.id === specialRatesCustomer.id) {
            setSelectedCustomer({
              ...selectedCustomer,
              specialRates,
              specialDiscountPercent,
            });
          }
        }}
      />
    </div>
  );
};
