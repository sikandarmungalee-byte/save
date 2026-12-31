import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  User,
  AdminBiometricCredential,
  CompanySettings,
  BusinessSettings,
  Customer,
  Product,
  Invoice,
  LineItem,
  DeliveryNote,
  Quotation,
  Payment,
  PaymentMethod,
  MerchantPaymentSubmission,
  CreditNote,
  CreditNoteItem,
  CreditNoteReason,
  CreditNoteSettlementMethod,
  CreditNoteSourceType,
  CustomerEnquiry,
  EnquiryCartItem,
  EnquiryCustomerType,
  EnquiryStatus,
  Lead,
  CommunicationLog,
  ERPDatabase,
  StaffMember,
  PayrollPayout,
  AttendanceRecord,
  StockPurchase,
  StockItemStatus,
  StockMovement,
  JournalEntry,
  UserLoginLog,
  MerchantOrder,
  MerchantOrderItem,
  MerchantReport,
  POSTransaction,
  POSSession,
  POSCartItem,
  ProductionLine,
  ProductionBatch,
  ProductionIngredientUsage,
  ProductionQualityCheck,
  MerchantPortalSettings,
  AdminLiveNewsItem,
  LiveNewsCategory
} from '../types/erp';
import {
  getSouthAfricaTimestamp,
  findStaffByEmployeeId,
  splitRegularAndOvertime,
  formatDurationHM,
} from '../utils/southAfricaTime';
import { db, testFirebaseConnection, handleFirestoreError, isFirestoreOfflineError, OperationType } from '../lib/firebase';
import { doc, getDoc, setDoc, onSnapshot, runTransaction } from 'firebase/firestore';
import { LEGACY_SHOWCASE_IDS, SHOWCASE_COLLECTION, ShowcaseProductItem } from '../components/showcase/showcaseData';
import { dispatchOrderPushNotification } from '../lib/fcmNotifications';
import { dispatchAppPushEvent } from '../lib/pushClient';
import { setApiAuthToken, clearApiAuthToken, withApiAuthHeaders } from '../lib/apiAuth';
import {
  hashPasswordClient,
  verifyPasswordClient,
  generateRandomPassword,
} from '../utils/passwordHash';
import {
  DEFAULT_MERCHANT_PORTAL_SETTINGS,
  normalizeMerchantSettings,
  checkMerchantPortalAccess,
  evaluateDeliveryScheduleConstraint,
  evaluateMerchantOrderMOQ,
  evaluateMerchantOutstandingHold,
} from '../utils/merchantRules';
import { savePaymentProof } from '../utils/paymentProofStorage';
import {
  MERGEABLE_ID_COLLECTIONS,
  CollectionBaselineMap,
  buildServerBaselineSnapshot,
  updateBaselineForKeys,
  threeWayMergeCollection,
  enforceCloudPayloadBudget,
} from '../utils/cloudMergeHelper';
import { verifyTotpToken, verifyBackupRecoveryCode } from '../utils/totpClient';
import { clearBiometricHintForUser, saveBiometricHint } from '../utils/biometricAuth';
import {
  computeDueDateFromTerms,
  isNoDueDate,
  NO_DUE_DATE_VALUE,
  resolveAccountPaymentTermsDays,
} from '../utils/paymentTerms';

export class TwoFactorRequiredError extends Error {
  public readonly code = 'TOTP_REQUIRED';
  public readonly userPreview: {
    id: string;
    name: string;
    email: string;
    role: User['role'];
  };

  constructor(user: User, message?: string) {
    super(message || 'Enter the 6-digit code from Google Authenticator to continue.');
    this.name = 'TwoFactorRequiredError';
    this.userPreview = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  }
}

function stripSensitiveAuthSecrets(user: User): User {
  const { totpSecret: _secret, totpBackupCodeHashes: _hashes, ...safe } = user;
  return {
    ...safe,
    totpEnabled: Boolean(user.totpEnabled && user.totpSecret),
  };
}

// Safe API caller for local / server endpoints
async function safeFetchJson<T = any>(
  url: string,
  options?: RequestInit
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  try {
    const res = await fetch(url, {
      ...options,
      headers: withApiAuthHeaders(options?.headers),
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: `Server communication response (${res.status})`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data,
        error: data?.error || `Request failed (${res.status})`,
      };
    }

    return { ok: true, status: res.status, data, error: undefined };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err?.message || 'Network error occurred.',
    };
  }
}

export const MASTER_ADMIN_USER: User = {
  id: 'usr_master_savoure',
  name: 'Master Admin',
  email: 'admin@savoure.co.za',
  password: '',
  role: 'super_admin',
  permissions: {
    manageUsers: true,
    invoices: true,
    creditNotes: true,
    deliveryNotes: true,
    quotations: true,
    payments: true,
    customers: true,
    catalog: true,
    reports: true,
    crmLeads: true,
    enquiries: true,
    databaseExplorer: true,
    companySettings: true,
  },
  status: 'active',
  createdAt: new Date().toISOString(),
  lastLogin: new Date().toISOString(),
};

export const INITIAL_COMPANY: CompanySettings = {
  companyName: 'Savouré (Pty) Ltd',
  tradingName: 'Savouré - A Taste of Tradition',
  registrationNumber: '',
  vatNumber: '',
  address: '',
  phone: '061 364 5712',
  email: 'info@savoure.co.za',
  website: 'https://savoure.co.za',
  currency: 'R',
  vatRate: 0,
  bankName: 'First National Bank (FNB)',
  accountHolder: 'Savouré (Pty) Ltd',
  accountNumber: '62983104821',
  branchCode: '250655',
  swiftCode: 'FIRNZAJJ',
  defaultPaymentTerms: 'Strictly 30 days from invoice date. Please use your invoice number as EFT payment reference.',
  invoicePrefix: 'INV-',
  footerText: 'Thank you for choosing Savouré. Premium flatbreads & artisanal pastries.',
  pinCode: '',
  logoUrl: '/images/savoure/savoure-logo.png',
};

// Exact legacy demo fixture IDs from earlier builds. Stripped cleanly on hydration
// so existing user-created ERP items are never touched while old cloud/local demo artifacts vanish.
const LEGACY_DEMO_IDS = {
  users: new Set(['usr_1791911737847']),
  emails: new Set(['rookshanal@icloud.com']),
  usernames: new Set(['roksh4']),
  customers: new Set(['cust_1791911619388']),
  products: new Set([
    'prod_spring_roll',
    'prod_samoosa_pastry',
    'prod_flaky_roti',
    'prod_tortilla_wraps',
    'prod_samoosa',
    'prod_tortilla',
    'prod_roti',
  ]),
  stockItemStatuses: new Set([
    'stk_flour_supreme',
    'stk_sunflower_oil',
    'stk_finished_spring_roll',
    'stk_finished_samoosa',
    'stk_finished_roti',
    'stk_finished_tortilla',
    'stk_01',
    'stk_02',
    'stk_03',
    'stk_04',
    'stk_05',
    'stk_06',
  ]),
  stockMovements: new Set(['sm_001', 'sm_002', 'sm_003', 'sm_initial_01', 'sm_initial_02', 'sm_init_1', 'sm_init_2']),
  merchantOrders: new Set(['ord_1001', 'ord_1002', 'ord_1003', 'ord_1004', 'ord_1005', 'ord_1006', 'ord_1007', 'ord_1008']),
  merchantReports: new Set(['rpt_past_001', 'rpt_past_002', 'rpt_past_003', 'rpt_past_004', 'rpt_past_005']),
  posSessions: new Set(['pos_ses_001']),
  posTransactions: new Set(['pos_tx_001']),
  productionLines: new Set(['line_01', 'line_02', 'line_03', 'line_04']),
  productionBatches: new Set(['batch_101', 'batch_102']),
  showcaseProducts: LEGACY_SHOWCASE_IDS,
  categories: new Set([
    'Pastry Sheets',
    'Artisanal Roti',
    'Tortillas & Wraps',
    'Flour & Grains',
    'Oils & Fats',
    'Ready Savouries',
  ]),
};

function isLegacyDemoUser(u: User | null | undefined): boolean {
  if (!u) return false;
  const email = (u.email || '').trim().toLowerCase();
  const username = ((u as any).username || '').trim().toLowerCase();
  return (
    LEGACY_DEMO_IDS.users.has(u.id) ||
    LEGACY_DEMO_IDS.emails.has(email) ||
    (Boolean(username) && LEGACY_DEMO_IDS.usernames.has(username))
  );
}

function stripLegacyDemoData(raw: Partial<ERPDatabase>): { cleaned: Partial<ERPDatabase>; stripped: boolean } {
  let stripped = false;
  const cleaned: Partial<ERPDatabase> = { ...raw };

  if (Array.isArray(raw.users)) {
    const filteredUsers = raw.users.filter((u) => !isLegacyDemoUser(u));
    if (filteredUsers.length !== raw.users.length) stripped = true;
    cleaned.users = filteredUsers.some((u) => u.email?.toLowerCase() === 'admin@savoure.co.za')
      ? filteredUsers
      : [MASTER_ADMIN_USER, ...filteredUsers];
  }

  if (Array.isArray(raw.customers)) {
    const filtered = raw.customers.filter((c) => !LEGACY_DEMO_IDS.customers.has(c.id));
    if (filtered.length !== raw.customers.length) stripped = true;
    cleaned.customers = filtered;
  }

  if (Array.isArray(raw.products)) {
    const filtered = raw.products.filter((p) => !LEGACY_DEMO_IDS.products.has(p.id));
    if (filtered.length !== raw.products.length) stripped = true;
    cleaned.products = filtered;
  }

  if (Array.isArray(raw.stockItemStatuses)) {
    const filtered = raw.stockItemStatuses.filter((s) => !LEGACY_DEMO_IDS.stockItemStatuses.has(s.id));
    if (filtered.length !== raw.stockItemStatuses.length) stripped = true;
    cleaned.stockItemStatuses = filtered;
  }

  if (Array.isArray(raw.stockMovements)) {
    const filtered = raw.stockMovements.filter((m) => !LEGACY_DEMO_IDS.stockMovements.has(m.id));
    if (filtered.length !== raw.stockMovements.length) stripped = true;
    cleaned.stockMovements = filtered;
  }

  if (Array.isArray(raw.merchantOrders)) {
    const filtered = raw.merchantOrders.filter((o) => !LEGACY_DEMO_IDS.merchantOrders.has(o.id));
    if (filtered.length !== raw.merchantOrders.length) stripped = true;
    cleaned.merchantOrders = filtered;
  }

  if (Array.isArray(raw.merchantReports)) {
    const filtered = raw.merchantReports.filter((r) => !LEGACY_DEMO_IDS.merchantReports.has(r.id));
    if (filtered.length !== raw.merchantReports.length) stripped = true;
    cleaned.merchantReports = filtered;
  }

  if (Array.isArray(raw.posSessions)) {
    const filtered = raw.posSessions.filter((s) => !LEGACY_DEMO_IDS.posSessions.has(s.id));
    if (filtered.length !== raw.posSessions.length) stripped = true;
    cleaned.posSessions = filtered;
  }

  if (Array.isArray(raw.posTransactions)) {
    const filtered = raw.posTransactions.filter((t) => !LEGACY_DEMO_IDS.posTransactions.has(t.id));
    if (filtered.length !== raw.posTransactions.length) stripped = true;
    cleaned.posTransactions = filtered;
  }

  if (Array.isArray(raw.productionLines)) {
    const demoSupervisors = new Set(['Yusuf Patel', 'Amina Dawood', 'Farouk Adams', 'Tariq Moosa']);
    const filtered = raw.productionLines.filter(
      (l) => !(LEGACY_DEMO_IDS.productionLines.has(l.id) && demoSupervisors.has(l.supervisor))
    );
    if (filtered.length !== raw.productionLines.length) stripped = true;
    cleaned.productionLines = filtered;
  }

  if (Array.isArray(raw.productionBatches)) {
    const filtered = raw.productionBatches.filter((b) => !LEGACY_DEMO_IDS.productionBatches.has(b.id));
    if (filtered.length !== raw.productionBatches.length) stripped = true;
    cleaned.productionBatches = filtered;
  }

  if (Array.isArray(raw.showcaseProducts)) {
    const filtered = raw.showcaseProducts.filter((s: any) => !LEGACY_DEMO_IDS.showcaseProducts.has(s?.id));
    if (filtered.length !== raw.showcaseProducts.length) stripped = true;
    cleaned.showcaseProducts = filtered;
  }

  if (Array.isArray(raw.categories)) {
    const activeProductCats = new Set(
      (cleaned.products || raw.products || [])
        .map((p) => (p?.category || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const filtered = raw.categories.filter((c) => {
      const trimmed = (c || '').trim();
      if (!trimmed) return false;
      if (LEGACY_DEMO_IDS.categories.has(trimmed) && !activeProductCats.has(trimmed.toLowerCase())) {
        return false;
      }
      return true;
    });
    if (filtered.length !== raw.categories.length) stripped = true;
    cleaned.categories = filtered;
  }

  return { cleaned, stripped };
}

interface ERPContextType {
  currentUser: User | null;
  setCurrentUser: (u: User | null) => void;
  login: (
    email: string,
    password: string,
    options?: { portal?: 'admin' | 'merchant'; totpCode?: string; backupCode?: string }
  ) => Promise<User>;
  loginWithBiometric: (
    userId: string,
    credentialId: string,
    options?: { totpCode?: string; backupCode?: string }
  ) => Promise<User>;
  logout: () => void;
  enableUserTotp: (userId: string, secret: string, backupCodeHashes: string[]) => Promise<void>;
  disableUserTotp: (userId: string) => Promise<void>;
  registerUserBiometric: (userId: string, credential: AdminBiometricCredential) => Promise<void>;
  removeUserBiometric: (userId: string, credentialId: string) => Promise<void>;
  users: User[];
  company: CompanySettings;
  merchantSettings: MerchantPortalSettings;
  updateMerchantSettings: (data: Partial<MerchantPortalSettings>) => Promise<MerchantPortalSettings>;
  businessSettings: BusinessSettings;
  updateBusinessSettings: (data: Partial<BusinessSettings>) => Promise<void>;
  getNextInvoiceNumber: () => string;
  customers: Customer[];
  products: Product[];
  invoices: Invoice[];
  deliveryNotes: DeliveryNote[];
  quotations: Quotation[];
  payments: Payment[];
  merchantPaymentSubmissions: MerchantPaymentSubmission[];
  creditNotes: CreditNote[];
  enquiries: CustomerEnquiry[];
  leads: Lead[];
  communications: CommunicationLog[];
  isLocked: boolean;
  lockApp: () => void;
  unlockApp: (pin: string) => boolean;
  syncStatus: 'synced' | 'syncing' | 'offline';
  lastSynced: string | null;
  cloudSyncError: string | null;
  pendingRetryCount: number;
  retryCloudSync: () => Promise<void>;
  dismissCloudSyncError: () => void;
  refreshData: () => Promise<void>;
  
  // User Management
  createUser: (data: Partial<User>) => Promise<User>;
  updateUser: (id: string, data: Partial<User>) => Promise<User>;
  deleteUser: (id: string) => Promise<void>;
  
  // Company Settings
  updateCompany: (data: Partial<CompanySettings>) => Promise<void>;
  
  // Customers
  createCustomer: (data: Partial<Customer>) => Promise<Customer>;
  updateCustomer: (id: string, data: Partial<Customer>) => Promise<Customer>;
  deleteCustomer: (id: string) => Promise<void>;
  
  // Products
  createProduct: (data: Partial<Product>) => Promise<Product>;
  bulkCreateProducts: (items: Partial<Product>[]) => Promise<Product[]>;
  updateProduct: (id: string, data: Partial<Product>) => Promise<Product>;
  deleteProduct: (id: string) => Promise<void>;
  toggleProductShowcase: (id: string) => Promise<boolean>;
  
  // Custom Product Categories
  categories: string[];
  createCategory: (name: string) => Promise<string[]>;
  deleteCategory: (name: string) => Promise<string[]>;
  
  // Invoices
  createInvoice: (data: any) => Promise<Invoice>;
  updateInvoice: (id: string, data: any) => Promise<Invoice>;
  cloneInvoice: (id: string) => Promise<Invoice>;
  generateDeliveryNoteFromInvoice: (invoiceId: string, details?: any) => Promise<DeliveryNote>;
  deleteInvoice: (id: string) => Promise<void>;
  
  // Delivery Notes
  createDeliveryNote: (data: any) => Promise<DeliveryNote>;
  updateDeliveryNote: (id: string, data: any) => Promise<DeliveryNote>;
  savePOD: (id: string, podData: { podSignature: string; podReceivedBy: string; notes?: string }) => Promise<DeliveryNote>;
  deleteDeliveryNote: (id: string) => Promise<void>;
  
  // Quotations
  createQuotation: (data: any) => Promise<Quotation>;
  updateQuotation: (id: string, data: any) => Promise<Quotation>;
  convertQuotation: (id: string) => Promise<{ quotation: Quotation; invoice: Invoice; deliveryNote: DeliveryNote }>;
  deleteQuotation: (id: string) => Promise<void>;
  
  // Payments
  recordPayment: (data: any) => Promise<Payment>;
  deletePayment: (id: string) => Promise<void>;
  submitMerchantPayment: (data: {
    invoiceId?: string;
    invoiceNumber?: string;
    invoiceTotalSnapshot?: number;
    invoiceBalanceSnapshot?: number;
    paymentType: 'FULL' | 'PARTIAL' | 'ON_ACCOUNT';
    amount: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceNumber: string;
    notes?: string;
    merchantId?: string;
    merchantName?: string;
    merchantStoreName?: string;
    merchantEmail?: string;
    customerId?: string;
    customerName?: string;
    branch?: string;
    proof?: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      dataUrl: string;
    } | null;
  }) => Promise<MerchantPaymentSubmission>;
  approveMerchantPaymentSubmission: (
    submissionId: string,
    options?: { approvedAmount?: number; reviewNotes?: string }
  ) => Promise<{ submission: MerchantPaymentSubmission; payment: Payment }>;
  rejectMerchantPaymentSubmission: (
    submissionId: string,
    reviewNotes: string
  ) => Promise<MerchantPaymentSubmission>;

  // Refunds & Credit Notes (Linked across Invoices, Orders, POS, Stock & Accounting)
  createCreditNote: (data: {
    sourceType?: CreditNoteSourceType;
    issueDate?: string;
    customerId?: string;
    customerName: string;
    customerTradingName?: string;
    customerVat?: string;
    branchId?: string;
    branchName?: string;
    invoiceId?: string;
    invoiceNumber?: string;
    merchantOrderId?: string;
    merchantOrderNumber?: string;
    posTransactionId?: string;
    posReceiptNumber?: string;
    items: Partial<CreditNoteItem>[];
    reason: CreditNoteReason;
    settlementMethod: CreditNoteSettlementMethod;
    refundReference?: string;
    restockItems?: boolean;
    notes?: string;
  }) => Promise<CreditNote>;
  voidCreditNote: (id: string, voidReason?: string) => Promise<void>;
  deleteCreditNote: (id: string) => Promise<void>;
  
  // Customer Enquiries (Website Cart & Trade Enquiries — Zero Prices)
  createEnquiry: (data: {
    source?: CustomerEnquiry['source'];
    customerName: string;
    companyName?: string;
    customerType: EnquiryCustomerType;
    email?: string;
    phone?: string;
    deliveryArea?: string;
    preferredSupplyFormat?: CustomerEnquiry['preferredSupplyFormat'];
    items?: Omit<EnquiryCartItem, 'id'>[];
    message?: string;
    staffNotes?: string;
  }) => Promise<CustomerEnquiry>;
  updateEnquiryStatus: (id: string, status: EnquiryStatus) => Promise<void>;
  updateEnquiryNotes: (id: string, staffNotes: string) => Promise<void>;
  deleteEnquiry: (id: string) => Promise<void>;

  // Leads & CRM
  createLead: (data: any) => Promise<Lead>;
  updateLead: (id: string, data: any) => Promise<Lead>;
  deleteLead: (id: string) => Promise<void>;
  addCommunication: (data: any) => Promise<CommunicationLog>;

  // Staff & Payroll / Overtime
  staff: StaffMember[];
  payrollPayouts: PayrollPayout[];
  attendanceRecords: AttendanceRecord[];
  createStaffMember: (data: Partial<StaffMember>) => Promise<StaffMember>;
  updateStaffMember: (id: string, data: Partial<StaffMember>) => Promise<StaffMember>;
  deleteStaffMember: (id: string) => Promise<void>;
  createPayrollPayout: (data: Partial<PayrollPayout>) => Promise<PayrollPayout>;
  updatePayrollPayout: (id: string, data: Partial<PayrollPayout>) => Promise<PayrollPayout>;
  deletePayrollPayout: (id: string) => Promise<void>;
  recordWorkerClockAction: (params: {
    employeeId: string;
    action: 'in' | 'out';
    note?: string;
  }) => Promise<{
    ok: boolean;
    record?: AttendanceRecord;
    error?: string;
    pushNotifiedDevices?: number;
  }>;
  adminManualClockOut: (recordId: string, note?: string) => Promise<void>;
  deleteAttendanceRecord: (recordId: string) => Promise<void>;
  refreshAttendanceFromServer: () => Promise<void>;

  // Stock Capturing, Slips & Inventory Management
  stockPurchases: StockPurchase[];
  stockItemStatuses: StockItemStatus[];
  stockMovements: StockMovement[];
  createStockPurchase: (data: Partial<StockPurchase>) => Promise<StockPurchase>;
  deleteStockPurchase: (id: string) => Promise<void>;
  createStockItemStatus: (data: Partial<StockItemStatus>) => Promise<StockItemStatus>;
  updateStockItemStatus: (id: string, data: Partial<StockItemStatus>) => Promise<StockItemStatus>;
  deleteStockItemStatus: (id: string) => Promise<void>;
  markStockAsFinished: (id: string) => Promise<void>;
  setStockQuantity: (id: string, quantity: number) => Promise<void>;
  recordStockMovement: (data: Partial<StockMovement>) => Promise<StockMovement>;
  deleteStockMovement: (id: string) => Promise<void>;

  // Accounting & Journal Entries
  journalEntries: JournalEntry[];
  createJournalEntry: (data: Partial<JournalEntry>) => Promise<JournalEntry>;
  deleteJournalEntry: (id: string) => Promise<void>;

  // User Login Logs & Security
  loginLogs: UserLoginLog[];
  recordLoginLog: (log: Partial<UserLoginLog>) => Promise<void>;
  resetUserPassword: (userId: string, newPassword: string) => Promise<void>;

  // Merchant Orders & Dispatches
  merchantOrders: MerchantOrder[];
  createMerchantOrder: (data: Partial<MerchantOrder>) => Promise<MerchantOrder>;
  updateMerchantOrderStatus: (id: string, status: MerchantOrder['status']) => Promise<MerchantOrder>;
  deleteMerchantOrder: (id: string) => Promise<void>;
  convertOrderToInvoice: (orderId: string) => Promise<Invoice>;

  // Merchant Historical Reports & Statements
  merchantReports: MerchantReport[];
  saveMerchantReport: (report: Partial<MerchantReport>) => Promise<MerchantReport>;
  deleteMerchantReport: (id: string) => Promise<void>;

  // Website Showcase Products Manager
  showcaseProducts: ShowcaseProductItem[];
  addShowcaseProduct: (item: Partial<ShowcaseProductItem>) => Promise<ShowcaseProductItem>;
  updateShowcaseProduct: (id: string, item: Partial<ShowcaseProductItem>) => Promise<ShowcaseProductItem>;
  removeShowcaseProduct: (id: string) => Promise<void>;
  toggleShowcaseProductActive: (id: string) => Promise<boolean>;

  // Point of Sale (POS) & Counter Till
  posTransactions: POSTransaction[];
  posSessions: POSSession[];
  activePOSSession: POSSession | null;
  openPOSSession: (openingFloat: number, notes?: string) => Promise<POSSession>;
  closePOSSession: (closingFloat: number, notes?: string) => Promise<POSSession>;
  createPOSTransaction: (data: Omit<POSTransaction, 'id' | 'receiptNumber' | 'createdAt'>) => Promise<POSTransaction>;
  refundPOSTransaction: (id: string, reason?: string) => Promise<void>;

  // Factory Production Lines & Bakery Runs
  productionLines: ProductionLine[];
  productionBatches: ProductionBatch[];
  addProductionLine: (data: Partial<ProductionLine>) => Promise<ProductionLine>;
  updateProductionLineStatus: (id: string, status: ProductionLine['status']) => Promise<void>;
  createProductionBatch: (data: Partial<ProductionBatch>) => Promise<ProductionBatch>;
  updateProductionBatchStatus: (batchId: string, status: ProductionBatch['status'], updates?: Partial<ProductionBatch>) => Promise<void>;
  completeProductionBatch: (batchId: string, actualYield: number, rejectedQuantity: number, qcNotes?: string) => Promise<void>;
  deleteProductionBatch: (batchId: string) => Promise<void>;
  
  // Admin Live News Bulletins
  liveNews: AdminLiveNewsItem[];
  addLiveNewsItem: (data: {
    title: string;
    message: string;
    category: LiveNewsCategory;
    priority: 'normal' | 'urgent';
    targetModuleId?: string;
    targetSubcategoryId?: string;
  }) => Promise<AdminLiveNewsItem>;
  toggleLiveNewsItem: (id: string) => Promise<void>;
  deleteLiveNewsItem: (id: string) => Promise<void>;

  // Database & Portability
  purgeMockData: () => Promise<void>;
  restoreBackup: (db: ERPDatabase) => Promise<void>;
}

const ERPContext = createContext<ERPContextType | null>(null);

const CACHE_KEY = 'apex_erp_cache';
const RECOVERY_VAULT_KEY = 'apex_erp_recovery_vault';
const USER_KEY = 'apex_erp_user';

function countSnapshotRecords(data: Partial<ERPDatabase> | null | undefined): number {
  if (!data || typeof data !== 'object') return 0;
  return (
    (data.products?.length || 0) +
    (data.customers?.length || 0) +
    (data.invoices?.length || 0) +
    (data.merchantOrders?.length || 0) +
    (data.quotations?.length || 0) +
    (data.deliveryNotes?.length || 0) +
    (data.payments?.length || 0) +
    (data.creditNotes?.length || 0) +
    (data.stockPurchases?.length || 0) +
    (data.stockItemStatuses?.length || 0) +
    (data.staff?.length || 0) +
    (data.attendanceRecords?.length || 0) +
    (data.leads?.length || 0) +
    (data.posTransactions?.length || 0) +
    Math.max(0, (data.users?.length || 0) - 1)
  );
}

function preserveCacheInRecoveryVaultIfRicher(candidateRaw: string | null) {
  if (!candidateRaw) return;
  try {
    const parsed = JSON.parse(candidateRaw) as Partial<ERPDatabase>;
    const candidateCount = countSnapshotRecords(parsed);
    if (candidateCount <= 0) return;

    const existingRaw = localStorage.getItem(RECOVERY_VAULT_KEY);
    if (existingRaw) {
      const existingParsed = JSON.parse(existingRaw) as Partial<ERPDatabase>;
      if (countSnapshotRecords(existingParsed) >= candidateCount) {
        return;
      }
    }
    localStorage.setItem(RECOVERY_VAULT_KEY, candidateRaw);
  } catch {}
}

export const normalizeProduct = (p: any, idx = 0): Product => {
  const parsePositivePrice = (val: any): number | undefined => {
    if (val === undefined || val === null || val === '') return undefined;
    const num = Number(val);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : undefined;
  };
  const retailPrice = parsePositivePrice(p?.retailPrice);
  const normalizedSizes = Array.isArray(p?.sizes)
    ? p.sizes.map((s: any) => {
        const szRetail = parsePositivePrice(s?.retailPrice);
        return {
          ...s,
          price: Number(s?.price) || 0,
          ...(szRetail !== undefined ? { retailPrice: szRetail } : {}),
        };
      })
    : undefined;

  return {
    id: p?.id || `prod_${Date.now()}_${idx}`,
    sku: p?.sku || `SKU-${String(idx + 1).padStart(3, '0')}`,
    name: p?.name || 'Untitled Product',
    category: (p?.category || '').trim(),
    packSize: p?.packSize || 'Single / Each',
    physicalSize: p?.physicalSize || 'Standard',
    unitPrice: Number(p?.unitPrice) || 0,
    ...(retailPrice !== undefined ? { retailPrice } : {}),
    costPrice: Number(p?.costPrice) || 0,
    vatApplicable: p?.vatApplicable !== undefined ? Boolean(p?.vatApplicable) : true,
    stockOnHand: Number(p?.stockOnHand) || 0,
    barcode: p?.barcode || undefined,
    showcase: p?.showcase !== undefined ? Boolean(p?.showcase) : true,
    description: p?.description || '',
    badge: p?.badge || '',
    packagingType: p?.packagingType || 'dozen',
    moq: p?.moq !== undefined && p?.moq !== null ? Math.max(0, Number(p.moq) || 0) : undefined,
    ...(normalizedSizes ? { sizes: normalizedSizes } : {}),
  };
};

function healInvoicesList(rawInvoices: Invoice[], customerList: Customer[], userList: User[]): { invoices: Invoice[]; changed: boolean } {
  let changed = false;
  const merchants = (userList || []).filter((u) => u.role === 'merchant');
  const healed = (rawInvoices || []).map((inv) => {
    let needsUpdate = false;
    let custId = inv.customerId;
    let merId = inv.merchantId;
    let merName = inv.merchantName;
    let merEmail = inv.merchantEmail;

    if (!custId || custId === 'cust_temp') {
      const matchCust = (customerList || []).find(
        (c) =>
          (inv.customerName && (c.registeredName.toLowerCase() === inv.customerName.toLowerCase() || c.tradingName.toLowerCase() === inv.customerName.toLowerCase())) ||
          (inv.customerTradingName && (c.registeredName.toLowerCase() === inv.customerTradingName.toLowerCase() || c.tradingName.toLowerCase() === inv.customerTradingName.toLowerCase()))
      );
      if (matchCust) {
        custId = matchCust.id;
        needsUpdate = true;
      }
    }

    if (!merId) {
      const matchMer = merchants.find(
        (m) =>
          (custId && (m.customerId === custId || m.id === custId)) ||
          (inv.customerName && (
            (m.merchantStoreName && m.merchantStoreName.toLowerCase() === inv.customerName.toLowerCase()) ||
            (m.customerName && m.customerName.toLowerCase() === inv.customerName.toLowerCase()) ||
            (m.name && m.name.toLowerCase() === inv.customerName.toLowerCase())
          )) ||
          (inv.customerTradingName && (
            (m.merchantStoreName && m.merchantStoreName.toLowerCase() === inv.customerTradingName.toLowerCase()) ||
            (m.customerName && m.customerName.toLowerCase() === inv.customerTradingName.toLowerCase())
          ))
      );
      if (matchMer) {
        merId = matchMer.id;
        merName = matchMer.merchantStoreName || matchMer.name;
        merEmail = matchMer.email;
        if (!custId || custId === 'cust_temp') {
          custId = matchMer.customerId || matchMer.id;
        }
        needsUpdate = true;
      }
    }

    if (needsUpdate) {
      changed = true;
      return {
        ...inv,
        customerId: custId,
        merchantId: merId,
        merchantName: merName,
        merchantEmail: merEmail,
      };
    }
    return inv;
  });

  return { invoices: healed, changed };
}

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved) as User;
      // SECURITY: Admin ERP accounts must NEVER stay logged in across reloads or app reopens.
      if (!parsed || isLegacyDemoUser(parsed) || parsed.role !== 'merchant') {
        localStorage.removeItem(USER_KEY);
        sessionStorage.removeItem(USER_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [users, setUsers] = useState<User[]>([MASTER_ADMIN_USER]);
  const [company, setCompany] = useState<CompanySettings>(INITIAL_COMPANY);
  const [merchantSettings, setMerchantSettings] = useState<MerchantPortalSettings>(DEFAULT_MERCHANT_PORTAL_SETTINGS);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNote[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [merchantPaymentSubmissions, setMerchantPaymentSubmissions] = useState<MerchantPaymentSubmission[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>([]);
  const [enquiries, setEnquiries] = useState<CustomerEnquiry[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [communications, setCommunications] = useState<CommunicationLog[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [payrollPayouts, setPayrollPayouts] = useState<PayrollPayout[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [stockPurchases, setStockPurchases] = useState<StockPurchase[]>([]);
  const [stockItemStatuses, setStockItemStatuses] = useState<StockItemStatus[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [loginLogs, setLoginLogs] = useState<UserLoginLog[]>([]);
  const [merchantOrders, setMerchantOrders] = useState<MerchantOrder[]>([]);
  const [merchantReports, setMerchantReports] = useState<MerchantReport[]>(() => {
    try {
      const saved = localStorage.getItem('savoure_merchant_reports');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((r: MerchantReport) => !LEGACY_DEMO_IDS.merchantReports.has(r.id));
    } catch {
      return [];
    }
  });
  const [showcaseProducts, setShowcaseProducts] = useState<ShowcaseProductItem[]>([]);
  const [posTransactions, setPosTransactions] = useState<POSTransaction[]>([]);
  const [posSessions, setPosSessions] = useState<POSSession[]>([]);
  const [productionLines, setProductionLines] = useState<ProductionLine[]>([]);
  const [productionBatches, setProductionBatches] = useState<ProductionBatch[]>([]);
  const [liveNews, setLiveNews] = useState<AdminLiveNewsItem[]>([]);

  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'offline'>('syncing');
  const [lastSynced, setLastSynced] = useState<string | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [pendingRetryCount, setPendingRetryCount] = useState<number>(0);

  const isWritingCloud = useRef(false);
  const syncStatusRef = useRef<'synced' | 'syncing' | 'offline'>(syncStatus);
  useEffect(() => {
    syncStatusRef.current = syncStatus;
  }, [syncStatus]);
  const currentUserRef = useRef<User | null>(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);
  const lastSyncedTimestampRef = useRef<number>(0);
  const lastServerSnapshotMsRef = useRef<number>(0);
  const hasCleanedCloudDemoRef = useRef<boolean>(false);
  const hasHealedInvoicesRef = useRef<boolean>(false);
  const hasFirestoreSnapshotRef = useRef<boolean>(false);
  const lastSafetyBackupTsRef = useRef<number>(0);
  const serverBaselineRef = useRef<CollectionBaselineMap>({});
  const cloudWriteChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingFailedWritesRef = useRef<Array<Partial<ERPDatabase>>>([]);
  const merchantSettingsRef = useRef<MerchantPortalSettings>(merchantSettings);
  useEffect(() => {
    merchantSettingsRef.current = merchantSettings;
  }, [merchantSettings]);
  const productsRef = useRef<Product[]>(products);
  useEffect(() => {
    productsRef.current = products;
  }, [products]);
  const usersRef = useRef<User[]>(users);
  useEffect(() => {
    usersRef.current = users;
  }, [users]);
  const liveNewsRef = useRef<AdminLiveNewsItem[]>(liveNews);
  useEffect(() => {
    liveNewsRef.current = liveNews;
  }, [liveNews]);
  const creditNotesRef = useRef<CreditNote[]>(creditNotes);
  useEffect(() => {
    creditNotesRef.current = creditNotes;
  }, [creditNotes]);
  const enquiriesRef = useRef<CustomerEnquiry[]>(enquiries);
  useEffect(() => {
    enquiriesRef.current = enquiries;
  }, [enquiries]);
  const merchantPaymentSubmissionsRef = useRef<MerchantPaymentSubmission[]>(merchantPaymentSubmissions);
  useEffect(() => {
    merchantPaymentSubmissionsRef.current = merchantPaymentSubmissions;
  }, [merchantPaymentSubmissions]);
  const invoicesRef = useRef<Invoice[]>(invoices);
  useEffect(() => {
    invoicesRef.current = invoices;
  }, [invoices]);
  const stockItemStatusesRef = useRef<StockItemStatus[]>(stockItemStatuses);
  useEffect(() => {
    stockItemStatusesRef.current = stockItemStatuses;
  }, [stockItemStatuses]);
  const stockMovementsRef = useRef<StockMovement[]>(stockMovements);
  useEffect(() => {
    stockMovementsRef.current = stockMovements;
  }, [stockMovements]);
  const journalEntriesRef = useRef<JournalEntry[]>(journalEntries);
  useEffect(() => {
    journalEntriesRef.current = journalEntries;
  }, [journalEntries]);
  const posTransactionsRef = useRef<POSTransaction[]>(posTransactions);
  useEffect(() => {
    posTransactionsRef.current = posTransactions;
  }, [posTransactions]);
  const attendanceRecordsRef = useRef<AttendanceRecord[]>(attendanceRecords);
  useEffect(() => {
    attendanceRecordsRef.current = attendanceRecords;
  }, [attendanceRecords]);
  const staffRef = useRef<StaffMember[]>(staff);
  useEffect(() => {
    staffRef.current = staff;
  }, [staff]);

  // Helper to persist state to local cache
  const persistToLocal = useCallback((override?: Partial<ERPDatabase>) => {
    try {
      const currentDb: ERPDatabase = {
        users,
        company,
        merchantSettings,
        customers,
        products,
        categories,
        invoices,
        deliveryNotes,
        quotations,
        payments,
        merchantPaymentSubmissions,
        creditNotes,
        enquiries,
        merchantOrders,
        merchantReports,
        showcaseProducts,
        posTransactions,
        posSessions,
        productionLines,
        productionBatches,
        leads,
        communications,
        staff,
        payrollPayouts,
        attendanceRecords,
        stockPurchases,
        stockItemStatuses,
        stockMovements,
        journalEntries,
        loginLogs,
        liveNews,
        lastUpdated: new Date().toISOString(),
        ...override,
      };
      localStorage.setItem(CACHE_KEY, JSON.stringify(currentDb));
    } catch (e) {
      console.warn('Cache write warning:', e);
    }
  }, [users, company, merchantSettings, customers, products, categories, invoices, deliveryNotes, quotations, payments, merchantPaymentSubmissions, creditNotes, enquiries, merchantOrders, merchantReports, showcaseProducts, posTransactions, posSessions, productionLines, productionBatches, leads, communications, staff, payrollPayouts, attendanceRecords, stockPurchases, stockItemStatuses, stockMovements, journalEntries, loginLogs, liveNews]);

  // Helper to sanitize payload and remove all undefined values recursively for Firestore compatibility
  const sanitizeForCloud = (obj: any): any => {
    return JSON.parse(
      JSON.stringify(obj, (_key, value) => {
        if (value === undefined) return null;
        return value;
      })
    );
  };

  const dismissCloudSyncError = useCallback(() => {
    setCloudSyncError(null);
  }, []);

  // Queue a failed cloud write so it is automatically retried when connectivity returns
  const enqueueFailedCloudWrite = useCallback((payload: Partial<ERPDatabase>) => {
    const queue = pendingFailedWritesRef.current;
    if (queue.length > 0) {
      // Merge into the latest queued delta to avoid unbounded growth
      queue[queue.length - 1] = { ...queue[queue.length - 1], ...payload };
    } else {
      queue.push(payload);
    }
    setPendingRetryCount(queue.length);
  }, []);

  // Synchronize state directly to Cloud Firestore using atomic 3-way-merge transactions
  // so simultaneous users (merchants, staff, workers, admins) NEVER overwrite each other's records.
  const syncToCloud = useCallback(async (data: Partial<ERPDatabase>) => {
    const sanitized = sanitizeForCloud(data) as Partial<ERPDatabase>;

    const executeWrite = async () => {
      isWritingCloud.current = true;
      setSyncStatus('syncing');
      const nowIso = new Date().toISOString();
      lastSyncedTimestampRef.current = Date.now();
      let firestoreOk = false;
      let committedPayload: Record<string, any> = sanitized as Record<string, any>;

      try {
        const erpRef = doc(db, 'erp', 'main');
        const writtenFields = await runTransaction(db, async (tx) => {
          const snap = await tx.get(erpRef);
          const serverData = snap.exists() ? (snap.data() as Record<string, any>) : {};

          const mergedFields: Record<string, any> = {};
          const mergeableSet = new Set<string>(MERGEABLE_ID_COLLECTIONS as readonly string[]);

          for (const [key, incomingVal] of Object.entries(sanitized)) {
            if (mergeableSet.has(key) && Array.isArray(incomingVal)) {
              if (snap.exists() && Array.isArray(serverData[key])) {
                mergedFields[key] = threeWayMergeCollection(
                  incomingVal,
                  serverData[key],
                  serverBaselineRef.current[key]
                );
              } else {
                mergedFields[key] = incomingVal;
              }
            } else {
              mergedFields[key] = incomingVal;
            }
          }

          // Enforce document size budget so erp/main never exceeds Firestore's 1 MiB limit
          const projectedDoc = {
            ...serverData,
            ...mergedFields,
            lastUpdated: nowIso,
          };
          const { payload: budgetedDoc, estimatedBytes, trimmed } = enforceCloudPayloadBudget(projectedDoc);

          if (trimmed) {
            if (Array.isArray(budgetedDoc.loginLogs)) {
              mergedFields.loginLogs = budgetedDoc.loginLogs;
            }
            if (Array.isArray(budgetedDoc.liveNews)) {
              mergedFields.liveNews = budgetedDoc.liveNews;
            }
          }

          if (estimatedBytes > 1_020_000) {
            throw new Error(
              'CLOUD_DOC_SIZE_LIMIT: Cloud database document is near the 1 MB limit. Please archive older records or remove large embedded files before saving.'
            );
          }

          tx.set(
            erpRef,
            {
              ...mergedFields,
              lastUpdated: nowIso,
            },
            { merge: true }
          );

          return mergedFields;
        });

        committedPayload = writtenFields;
        updateBaselineForKeys(serverBaselineRef.current, writtenFields, Object.keys(writtenFields));
        firestoreOk = true;
        lastServerSnapshotMsRef.current = Date.now();
        setSyncStatus('synced');
        setLastSynced(new Date().toLocaleTimeString());
        setCloudSyncError(null);
      } catch (err: any) {
        const rawMsg = String(err?.message || '');
        const lowerMsg = rawMsg.toLowerCase();

        if (rawMsg.includes('CLOUD_DOC_SIZE_LIMIT') || lowerMsg.includes('exceeds the maximum allowed size')) {
          handleFirestoreError(err, OperationType.WRITE, 'erp/main');
          setCloudSyncError(
            'Cloud save hit the 1 MB document limit. Your changes are kept locally — please reduce large image uploads or archive old records.'
          );
          setSyncStatus('offline');
        } else if (lowerMsg.includes('quota exceeded') || lowerMsg.includes('resource-exhausted')) {
          handleFirestoreError(err, OperationType.WRITE, 'erp/main');
          enqueueFailedCloudWrite(sanitized);
          setCloudSyncError(
            'Daily cloud database quota reached. Your changes are saved locally and queued — quota resets daily at midnight Pacific time.'
          );
          setSyncStatus('offline');
        } else if (isFirestoreOfflineError(err)) {
          console.warn('[Firebase Cloud Sync] Client operating offline; changes cached locally and queued for retry.');
          enqueueFailedCloudWrite(sanitized);
          setCloudSyncError(
            'Internet connection interrupted — your changes are saved locally and will sync automatically when you reconnect.'
          );
          setSyncStatus('offline');
        } else {
          handleFirestoreError(err, OperationType.WRITE, 'erp/main');
          enqueueFailedCloudWrite(sanitized);
          setCloudSyncError(
            'Cloud save encountered a temporary error. Your changes are saved locally — click Retry Save to sync now.'
          );
          setSyncStatus('offline');
        }
      }

      // Background mirror to Node.js backend database when reachable
      try {
        await safeFetchJson('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...committedPayload, lastUpdated: nowIso }),
        });
      } catch (serverErr: any) {
        if (!firestoreOk) {
          console.warn('[Server Sync Notice]:', serverErr?.message);
        }
      }

      setTimeout(() => {
        isWritingCloud.current = false;
      }, 450);
    };

    const nextInChain = cloudWriteChainRef.current.then(executeWrite, executeWrite);
    cloudWriteChainRef.current = nextInChain.catch(() => {});
    return nextInChain;
  }, [enqueueFailedCloudWrite]);

  // Flush any queued offline/failed cloud writes
  const retryCloudSync = useCallback(async () => {
    const queued = pendingFailedWritesRef.current.splice(0, pendingFailedWritesRef.current.length);
    setPendingRetryCount(0);
    if (queued.length === 0) {
      setCloudSyncError(null);
      return;
    }
    const mergedPending = queued.reduce<Partial<ERPDatabase>>(
      (acc, chunk) => ({ ...acc, ...chunk }),
      {}
    );
    await syncToCloud(mergedPending);
  }, [syncToCloud]);

  // Apply an authoritative database snapshot across all 24 collections
  const applyDatabaseSnapshot = useCallback((
    raw: Partial<ERPDatabase>,
    options: { respectEmptyArrays?: boolean; persistCleanedToCloud?: boolean } = {}
  ): { cleaned: Partial<ERPDatabase>; stripped: boolean } => {
    const { respectEmptyArrays = true, persistCleanedToCloud = false } = options;
    const { cleaned, stripped } = stripLegacyDemoData(raw);

    if (cleaned.company) setCompany(cleaned.company);
    if (cleaned.merchantSettings) {
      const normalized = normalizeMerchantSettings(cleaned.merchantSettings);
      merchantSettingsRef.current = normalized;
      setMerchantSettings(normalized);
    }
    if (Array.isArray(cleaned.categories) && (respectEmptyArrays || cleaned.categories.length > 0)) {
      setCategories(cleaned.categories);
    }

    const activeUsers = Array.isArray(cleaned.users) ? cleaned.users : [MASTER_ADMIN_USER];
    if (Array.isArray(cleaned.users)) {
      usersRef.current = activeUsers;
      setUsers(activeUsers);
      setCurrentUser((prev) => {
        if (!prev) return prev;
        const fresh = activeUsers.find((u) => u.id === prev.id);
        if (!fresh) return prev;
        const nextMerged = stripSensitiveAuthSecrets({ ...prev, ...fresh });
        return JSON.stringify(prev) === JSON.stringify(nextMerged) ? prev : nextMerged;
      });
    }

    const activeCustomers = Array.isArray(cleaned.customers) ? cleaned.customers : [];
    if (Array.isArray(cleaned.customers) && (respectEmptyArrays || cleaned.customers.length > 0)) {
      setCustomers(activeCustomers);
    }

    if (Array.isArray(cleaned.products) && (respectEmptyArrays || cleaned.products.length > 0)) {
      const normalizedProducts = cleaned.products.map((p, i) => normalizeProduct(p, i));
      productsRef.current = normalizedProducts;
      setProducts(normalizedProducts);
    }

    if (Array.isArray(cleaned.invoices) && (respectEmptyArrays || cleaned.invoices.length > 0)) {
      const { invoices: healedInvs, changed } = healInvoicesList(
        cleaned.invoices,
        activeCustomers,
        activeUsers
      );
      setInvoices(healedInvs);
      cleaned.invoices = healedInvs;
      // Only run one-time invoice heal persistence from an Admin session (never from concurrent merchant listeners)
      const isSignedInAdmin = Boolean(currentUserRef.current && currentUserRef.current.role !== 'merchant');
      if (
        changed &&
        isSignedInAdmin &&
        !hasHealedInvoicesRef.current &&
        !isWritingCloud.current &&
        persistCleanedToCloud
      ) {
        hasHealedInvoicesRef.current = true;
        setTimeout(() => {
          void syncToCloud({ invoices: healedInvs });
        }, 1200);
      }
    }

    if (Array.isArray(cleaned.deliveryNotes) && (respectEmptyArrays || cleaned.deliveryNotes.length > 0)) {
      setDeliveryNotes(cleaned.deliveryNotes);
    }
    if (Array.isArray(cleaned.quotations) && (respectEmptyArrays || cleaned.quotations.length > 0)) {
      setQuotations(cleaned.quotations);
    }
    if (Array.isArray(cleaned.payments) && (respectEmptyArrays || cleaned.payments.length > 0)) {
      setPayments(cleaned.payments);
    }
    if (
      Array.isArray(cleaned.merchantPaymentSubmissions) &&
      (respectEmptyArrays || cleaned.merchantPaymentSubmissions.length > 0)
    ) {
      merchantPaymentSubmissionsRef.current = cleaned.merchantPaymentSubmissions;
      setMerchantPaymentSubmissions(cleaned.merchantPaymentSubmissions);
    }
    if (Array.isArray(cleaned.creditNotes) && (respectEmptyArrays || cleaned.creditNotes.length > 0)) {
      creditNotesRef.current = cleaned.creditNotes;
      setCreditNotes(cleaned.creditNotes);
    }
    if (Array.isArray(cleaned.enquiries) && (respectEmptyArrays || cleaned.enquiries.length > 0)) {
      enquiriesRef.current = cleaned.enquiries;
      setEnquiries(cleaned.enquiries);
    }
    if (Array.isArray(cleaned.merchantOrders) && (respectEmptyArrays || cleaned.merchantOrders.length > 0)) {
      setMerchantOrders(cleaned.merchantOrders);
    }
    if (Array.isArray(cleaned.merchantReports) && (respectEmptyArrays || cleaned.merchantReports.length > 0)) {
      setMerchantReports(cleaned.merchantReports);
      try {
        localStorage.setItem('savoure_merchant_reports', JSON.stringify(cleaned.merchantReports));
      } catch {}
    }
    if (Array.isArray(cleaned.showcaseProducts) && (respectEmptyArrays || cleaned.showcaseProducts.length > 0)) {
      setShowcaseProducts(cleaned.showcaseProducts);
    }
    if (Array.isArray(cleaned.posTransactions) && (respectEmptyArrays || cleaned.posTransactions.length > 0)) {
      setPosTransactions(cleaned.posTransactions);
    }
    if (Array.isArray(cleaned.posSessions) && (respectEmptyArrays || cleaned.posSessions.length > 0)) {
      setPosSessions(cleaned.posSessions);
    }
    if (Array.isArray(cleaned.productionLines) && (respectEmptyArrays || cleaned.productionLines.length > 0)) {
      setProductionLines(cleaned.productionLines);
    }
    if (Array.isArray(cleaned.productionBatches) && (respectEmptyArrays || cleaned.productionBatches.length > 0)) {
      setProductionBatches(cleaned.productionBatches);
    }
    if (Array.isArray(cleaned.leads) && (respectEmptyArrays || cleaned.leads.length > 0)) {
      setLeads(cleaned.leads);
    }
    if (Array.isArray(cleaned.communications) && (respectEmptyArrays || cleaned.communications.length > 0)) {
      setCommunications(cleaned.communications);
    }
    if (Array.isArray(cleaned.staff) && (respectEmptyArrays || cleaned.staff.length > 0)) {
      staffRef.current = cleaned.staff;
      setStaff(cleaned.staff);
    }
    if (Array.isArray(cleaned.payrollPayouts) && (respectEmptyArrays || cleaned.payrollPayouts.length > 0)) {
      setPayrollPayouts(cleaned.payrollPayouts);
    }
    if (Array.isArray(cleaned.attendanceRecords) && (respectEmptyArrays || cleaned.attendanceRecords.length > 0)) {
      attendanceRecordsRef.current = cleaned.attendanceRecords;
      setAttendanceRecords(cleaned.attendanceRecords);
    }
    if (Array.isArray(cleaned.stockPurchases) && (respectEmptyArrays || cleaned.stockPurchases.length > 0)) {
      setStockPurchases(cleaned.stockPurchases);
    }
    if (Array.isArray(cleaned.stockItemStatuses) && (respectEmptyArrays || cleaned.stockItemStatuses.length > 0)) {
      setStockItemStatuses(cleaned.stockItemStatuses);
    }
    if (Array.isArray(cleaned.stockMovements) && (respectEmptyArrays || cleaned.stockMovements.length > 0)) {
      setStockMovements(cleaned.stockMovements);
    }
    if (Array.isArray(cleaned.journalEntries) && (respectEmptyArrays || cleaned.journalEntries.length > 0)) {
      setJournalEntries(cleaned.journalEntries);
    }
    if (Array.isArray(cleaned.loginLogs) && (respectEmptyArrays || cleaned.loginLogs.length > 0)) {
      setLoginLogs(cleaned.loginLogs);
    }
    if (Array.isArray(cleaned.liveNews) && (respectEmptyArrays || cleaned.liveNews.length > 0)) {
      liveNewsRef.current = cleaned.liveNews;
      setLiveNews(cleaned.liveNews);
    }

    if (cleaned.lastUpdated) {
      const ts = new Date(cleaned.lastUpdated).getTime();
      if (!Number.isNaN(ts)) {
        lastSyncedTimestampRef.current = Math.max(lastSyncedTimestampRef.current, ts);
      }
    }

    try {
      const existingCacheRaw = localStorage.getItem(CACHE_KEY);
      if (existingCacheRaw) {
        preserveCacheInRecoveryVaultIfRicher(existingCacheRaw);
      }
      localStorage.setItem(CACHE_KEY, JSON.stringify(cleaned));
      if (countSnapshotRecords(cleaned) > 0) {
        preserveCacheInRecoveryVaultIfRicher(JSON.stringify(cleaned));
      }
    } catch {}

    return { cleaned, stripped };
  }, [syncToCloud]);

  // Persist ONLY Merchant Portal sessions; Admin ERP sessions stay strictly in memory
  useEffect(() => {
    try {
      if (currentUser && !isLegacyDemoUser(currentUser) && currentUser.role === 'merchant') {
        localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
        sessionStorage.setItem(USER_KEY, JSON.stringify(currentUser));
      } else {
        localStorage.removeItem(USER_KEY);
        sessionStorage.removeItem(USER_KEY);
      }
    } catch {}
  }, [currentUser]);

  // Auto-logout Admin ERP sessions after 5 minutes of inactivity or 2 minutes hidden in background
  useEffect(() => {
    if (!currentUser || currentUser.role === 'merchant') return;

    const IDLE_LIMIT_MS = 5 * 60 * 1000;
    const HIDDEN_LIMIT_MS = 2 * 60 * 1000;
    let lastActivityAt = Date.now();
    let hiddenSince: number | null = null;

    const forceAdminReauth = (reason: string) => {
      const active = currentUserRef.current;
      if (!active || active.role === 'merchant') return;
      setCurrentUser(null);
      try {
        localStorage.removeItem(USER_KEY);
        sessionStorage.removeItem(USER_KEY);
      } catch {}
      // Keep audit trail without blocking UI
      void recordLoginLog({
        userId: active.id,
        userName: active.name,
        userEmail: active.email,
        action: 'LOGOUT',
        status: 'SUCCESS',
        details: reason,
      });
    };

    const bumpActivity = () => {
      lastActivityAt = Date.now();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenSince = Date.now();
      } else {
        if (hiddenSince !== null && Date.now() - hiddenSince >= HIDDEN_LIMIT_MS) {
          forceAdminReauth('Auto sign-out: Admin app was left in the background');
          return;
        }
        hiddenSince = null;
        if (Date.now() - lastActivityAt >= IDLE_LIMIT_MS) {
          forceAdminReauth('Auto sign-out: Admin session expired due to inactivity');
        }
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    events.forEach((evt) => window.addEventListener(evt, bumpActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibilityChange);

    const idleInterval = window.setInterval(() => {
      if (Date.now() - lastActivityAt >= IDLE_LIMIT_MS) {
        forceAdminReauth('Auto sign-out: Admin session expired due to inactivity');
      }
    }, 15_000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, bumpActivity));
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(idleInterval);
    };
  }, [currentUser?.id, currentUser?.role]);

  // Manual refresh trigger (Cloud Firestore authoritative, server /api/sync fallback)
  const refreshData = useCallback(async () => {
    try {
      setSyncStatus('syncing');
      let firestoreLoaded = false;

      try {
        const snap = await getDoc(doc(db, 'erp', 'main'));
        firestoreLoaded = true;
        if (snap.exists()) {
          const cloudData = snap.data() as Partial<ERPDatabase>;
          const { cleaned } = applyDatabaseSnapshot(cloudData, { respectEmptyArrays: true });
          serverBaselineRef.current = buildServerBaselineSnapshot(cleaned);
          lastServerSnapshotMsRef.current = Date.now();
        }
        setSyncStatus('synced');
        setLastSynced(new Date().toLocaleTimeString());
      } catch (fsErr) {
        if (isFirestoreOfflineError(fsErr)) {
          setSyncStatus('offline');
        } else {
          handleFirestoreError(fsErr, OperationType.GET, 'erp/main');
          setSyncStatus('offline');
        }
      }

      if (!firestoreLoaded) {
        const res = await safeFetchJson<ERPDatabase>('/api/sync');
        if (res.ok && res.data) {
          applyDatabaseSnapshot(res.data, { respectEmptyArrays: true });
          setLastSynced(new Date().toLocaleTimeString());
        }
      }
    } catch {
      setSyncStatus('offline');
    }
  }, [applyDatabaseSnapshot]);

  // Load from local storage initially (and immediately lock any pre-wipe data into the Recovery Vault)
  useEffect(() => {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        preserveCacheInRecoveryVaultIfRicher(cached);
        const parsed: ERPDatabase = JSON.parse(cached);
        applyDatabaseSnapshot(parsed, { respectEmptyArrays: true });
      }
    } catch (e) {
      console.warn('Cache parse error:', e);
    }
  }, [applyDatabaseSnapshot]);

  // REAL-TIME CLOUD FIRESTORE & SERVER SYNCHRONIZATION
  useEffect(() => {
    let mounted = true;
    let backupTimerId: ReturnType<typeof setTimeout> | null = null;
    setSyncStatus('syncing');

    // Verify live Cloud Firestore connectivity on boot
    testFirebaseConnection().then((connected) => {
      if (!mounted) return;
      if (!connected) {
        setSyncStatus('offline');
      }
    });

    // Hydrate from server backend only if Firestore has not yet delivered data
    safeFetchJson<ERPDatabase>('/api/sync').then((res) => {
      if (!mounted || !res.ok || !res.data || hasFirestoreSnapshotRef.current) return;
      const srvTs = res.data.lastUpdated ? new Date(res.data.lastUpdated).getTime() : 0;
      if (lastSyncedTimestampRef.current === 0 || srvTs > lastSyncedTimestampRef.current) {
        applyDatabaseSnapshot(res.data, { respectEmptyArrays: true });
      }
    }).catch(() => {});

    // Real-time Cloud Firestore subscription (single source of truth across devices)
    const unsub = onSnapshot(doc(db, 'erp', 'main'), (snapshot) => {
      if (!mounted) return;
      if (snapshot.exists()) {
        hasFirestoreSnapshotRef.current = true;
        const cloudData = snapshot.data() as Partial<ERPDatabase>;
        const { cleaned, stripped } = applyDatabaseSnapshot(cloudData, {
          respectEmptyArrays: true,
          persistCleanedToCloud: true,
        });

        // Update 3-way merge baseline whenever an authoritative server snapshot arrives
        if (!snapshot.metadata.fromCache) {
          serverBaselineRef.current = buildServerBaselineSnapshot(cleaned);
          lastServerSnapshotMsRef.current = Date.now();
        }

        const isSignedInAdmin = Boolean(
          currentUserRef.current && currentUserRef.current.role !== 'merchant'
        );

        // If cloud document still held legacy demo artifacts, scrub once from an Admin session (outside snapshot tick)
        if (stripped && isSignedInAdmin && !hasCleanedCloudDemoRef.current) {
          hasCleanedCloudDemoRef.current = true;
          const scrubPayload = sanitizeForCloud({
            users: cleaned.users,
            customers: cleaned.customers,
            products: cleaned.products,
            stockItemStatuses: cleaned.stockItemStatuses,
            stockMovements: cleaned.stockMovements,
            merchantOrders: cleaned.merchantOrders,
            merchantReports: cleaned.merchantReports,
            posSessions: cleaned.posSessions,
            posTransactions: cleaned.posTransactions,
            productionLines: cleaned.productionLines,
            productionBatches: cleaned.productionBatches,
            showcaseProducts: cleaned.showcaseProducts ?? [],
            categories: cleaned.categories ?? [],
            lastUpdated: new Date().toISOString(),
          });
          setTimeout(() => {
            setDoc(doc(db, 'erp', 'main'), scrubPayload, { merge: true }).catch(() => {});
            safeFetchJson('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(scrubPayload),
            }).catch(() => {});
          }, 1500);
        }

        // Scheduled Admin-only safety backup (max once per 30 min, deferred outside onSnapshot)
        const hasRealBusinessData =
          (cleaned.products?.length || 0) > 0 ||
          (cleaned.customers?.length || 0) > 0 ||
          (cleaned.invoices?.length || 0) > 0 ||
          (cleaned.merchantOrders?.length || 0) > 0;
        const nowMs = Date.now();
        if (
          isSignedInAdmin &&
          hasRealBusinessData &&
          !snapshot.metadata.fromCache &&
          nowMs - lastSafetyBackupTsRef.current > 30 * 60 * 1000
        ) {
          lastSafetyBackupTsRef.current = nowMs;
          const { payload: safeBackup } = enforceCloudPayloadBudget(
            sanitizeForCloud({
              ...cleaned,
              backupSavedAt: new Date().toISOString(),
            })
          );
          if (backupTimerId) clearTimeout(backupTimerId);
          backupTimerId = setTimeout(() => {
            if (!mounted) return;
            setDoc(doc(db, 'erp_backups', 'latest_nonempty'), safeBackup, { merge: false }).catch(() => {});
          }, 8000);
        }

        setSyncStatus('synced');
        setLastSynced(new Date().toLocaleTimeString());
      } else {
        // CRITICAL DATA PROTECTION: Never overwrite erp/main with empty arrays when !snapshot.exists().
        if (snapshot.metadata.fromCache) {
          return;
        }
        hasFirestoreSnapshotRef.current = true;
        setSyncStatus('synced');
        setLastSynced(new Date().toLocaleTimeString());
      }
    }, (error) => {
      if (!mounted) return;
      if (isFirestoreOfflineError(error)) {
        console.warn('[Cloud Sync] Client operating in resilient offline cache mode.');
      } else {
        handleFirestoreError(error, OperationType.GET, 'erp/main');
      }
      setSyncStatus('offline');
    });

    // Only re-fetch when coming back online or returning to a stale/offline tab (>5 min),
    // avoiding redundant Firestore reads on every tab switch while onSnapshot is live.
    const handleOnlineReconnect = () => {
      if (pendingFailedWritesRef.current.length > 0) {
        void retryCloudSync();
      }
      void refreshData();
    };

    const handleVisibilitySync = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
      if (pendingFailedWritesRef.current.length > 0) {
        void retryCloudSync();
      }
      const isStale = Date.now() - lastServerSnapshotMsRef.current > 5 * 60 * 1000;
      if (syncStatusRef.current === 'offline' || isStale) {
        void refreshData();
      }
    };

    window.addEventListener('online', handleOnlineReconnect);
    document.addEventListener('visibilitychange', handleVisibilitySync);

    return () => {
      mounted = false;
      if (backupTimerId) clearTimeout(backupTimerId);
      unsub();
      window.removeEventListener('online', handleOnlineReconnect);
      document.removeEventListener('visibilitychange', handleVisibilitySync);
    };
  }, [applyDatabaseSnapshot, refreshData, retryCloudSync]);

  // User Login Logs & Security Audit
  const recordLoginLog = useCallback(async (logData: Partial<UserLoginLog>) => {
    const newLog: UserLoginLog = {
      id: 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      userId: logData.userId || currentUser?.id || 'guest',
      userName: logData.userName || currentUser?.name || 'Anonymous User',
      userEmail: logData.userEmail || currentUser?.email || '',
      action: logData.action || 'LOGIN',
      status: logData.status || 'SUCCESS',
      timestamp: new Date().toISOString(),
      device: logData.device || (typeof navigator !== 'undefined' && navigator.userAgent?.includes('Mobile') ? 'Mobile Device' : 'Desktop Workstation'),
      details: logData.details || '',
    };
    setLoginLogs((prev) => {
      const updated = [newLog, ...prev.slice(0, 99)];
      persistToLocal({ loginLogs: updated });
      if (hasFirestoreSnapshotRef.current) {
        syncToCloud({ loginLogs: updated });
      }
      return updated;
    });
  }, [currentUser, persistToLocal, syncToCloud]);

  // Authentication: Login & Logout (supports username or email + Google Authenticator 2FA)
  const login = async (
    identifier: string,
    password: string,
    options?: { portal?: 'admin' | 'merchant'; totpCode?: string; backupCode?: string }
  ): Promise<User> => {
    const cleanId = identifier.trim().toLowerCase();
    const cleanPassword = password.trim();
    const portal = options?.portal;
    const totpCode = (options?.totpCode || '').trim();
    const backupCode = (options?.backupCode || '').trim();

    // Helper: enforce Google Authenticator 2FA for any internal admin/staff user that has it enabled
    const verifyAndConsumeTwoFactor = async (
      candidate: User,
      currentUsersSnapshot: User[]
    ): Promise<User> => {
      if (candidate.role === 'merchant' || !candidate.totpEnabled || !candidate.totpSecret) {
        return candidate;
      }

      if (!totpCode && !backupCode) {
        throw new TwoFactorRequiredError(
          candidate,
          'Enter the 6-digit verification code from your Google Authenticator app.'
        );
      }

      let verified = false;
      let consumedBackupIndex = -1;

      if (totpCode) {
        verified = await verifyTotpToken(candidate.totpSecret, totpCode);
      } else if (backupCode) {
        const storedHashes = Array.isArray(candidate.totpBackupCodeHashes)
          ? candidate.totpBackupCodeHashes
          : [];
        const backupRes = await verifyBackupRecoveryCode(backupCode, storedHashes);
        verified = backupRes.valid;
        consumedBackupIndex = backupRes.matchedIndex;
      }

      if (!verified) {
        await recordLoginLog({
          userId: candidate.id,
          userName: candidate.name,
          userEmail: candidate.email,
          action: 'TOTP_FAILED',
          status: 'FAILED',
          details: backupCode
            ? 'Failed 2-step verification: Invalid recovery code'
            : 'Failed 2-step verification: Invalid or expired Google Authenticator code',
        });
        throw new TwoFactorRequiredError(
          candidate,
          backupCode
            ? 'That recovery code is invalid or was already used.'
            : 'Invalid or expired 6-digit code. Check Google Authenticator and try again.'
        );
      }

      if (consumedBackupIndex >= 0 && Array.isArray(candidate.totpBackupCodeHashes)) {
        const remainingHashes = candidate.totpBackupCodeHashes.filter(
          (_, idx) => idx !== consumedBackupIndex
        );
        const updatedCandidate: User = {
          ...candidate,
          totpBackupCodeHashes: remainingHashes,
        };
        const updatedList = currentUsersSnapshot.map((u) =>
          u.id === candidate.id ? updatedCandidate : u
        );
        usersRef.current = updatedList;
        setUsers(updatedList);
        persistToLocal({ users: updatedList });
        await syncToCloud({ users: updatedList });
        return updatedCandidate;
      }

      return candidate;
    };

    // Look up all accounts (including admin@savoure.co.za) directly from stored records — no hardcoded passwords!

    // Check users in state / cloud by email, username, phone, or name
    let effectiveMerchantSettings = merchantSettings;
    let sourceUsers = usersRef.current.length > 0 ? usersRef.current : users;
    const findMatchingUser = (list: User[]) =>
      list.find(
        (u) =>
          !isLegacyDemoUser(u) &&
          (u.email.toLowerCase() === cleanId ||
            (u as any).username?.toLowerCase() === cleanId ||
            u.name.toLowerCase() === cleanId ||
            (Boolean((u as any).merchantPhone) && (u as any).merchantPhone.toLowerCase() === cleanId))
      );

    let matchedUser = findMatchingUser(sourceUsers);
    let cloudAuthoritativeUser: User | undefined;

    // ALWAYS consult live Firestore before authenticating when:
    // - no match yet, OR
    // - Firestore snapshot has not yet delivered authoritative data, OR
    // - signing into the Admin ERP / matching a non-merchant account (so 2FA is never bypassed by stale cache), OR
    // - cached record is missing password or TOTP secret (e.g. initial placeholder or sanitized /api/sync).
    const mustRefreshFromCloud =
      !matchedUser ||
      !hasFirestoreSnapshotRef.current ||
      portal === 'admin' ||
      matchedUser.role !== 'merchant' ||
      !matchedUser.password ||
      Boolean(matchedUser.totpEnabled && !matchedUser.totpSecret);

    if (mustRefreshFromCloud) {
      try {
        const snap = await getDoc(doc(db, 'erp', 'main'));
        if (snap.exists()) {
          const cloud = snap.data() as Partial<ERPDatabase>;
          if (cloud.merchantSettings) {
            effectiveMerchantSettings = normalizeMerchantSettings(cloud.merchantSettings);
          }
          if (Array.isArray(cloud.users) && cloud.users.length > 0) {
            sourceUsers = cloud.users;
            const freshMatch = findMatchingUser(cloud.users);
            if (freshMatch) {
              matchedUser = freshMatch;
              cloudAuthoritativeUser = freshMatch;
              hasFirestoreSnapshotRef.current = true;
            }
          }
        }
      } catch (e) {
        console.warn('Firestore direct user lookup error:', e);
      }
    }

    // Fallback 2: check server endpoint if reachable
    let serverIssuedToken: string | null = null;
    let verifiedViaServer = false;
    if (!matchedUser) {
      try {
        const res = await safeFetchJson<{
          success: boolean;
          requiresTwoFactor?: boolean;
          user: User;
          token?: string;
        }>('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: identifier.trim(),
            password: password.trim(),
            portal,
            totpCode: totpCode || undefined,
            backupCode: backupCode || undefined,
          }),
        });
        if (res.ok && res.data?.user && !isLegacyDemoUser(res.data.user)) {
          matchedUser = res.data.user;
          serverIssuedToken = res.data.token || null;
          verifiedViaServer = true;
        } else if (res.data?.requiresTwoFactor) {
          throw new TwoFactorRequiredError(
            {
              id: 'pending',
              name: identifier.trim(),
              email: identifier.trim(),
              role: 'sales',
              permissions: {} as any,
              status: 'active',
              createdAt: '',
              totpEnabled: true,
            },
            res.error || 'Enter the 6-digit code from Google Authenticator.'
          );
        } else if (res.status === 403 && res.error) {
          throw new Error(res.error);
        }
      } catch (err: any) {
        if (err instanceof TwoFactorRequiredError || err?.code === 'TOTP_REQUIRED') {
          throw err;
        }
        if (
          err?.message &&
          (err.message.includes('closed') ||
            err.message.includes('paused') ||
            err.message.includes('window') ||
            err.message.includes('disabled') ||
            err.message.includes('Merchant accounts') ||
            err.message.includes('Admin ERP'))
        ) {
          throw err;
        }
      }
    }

    if (matchedUser) {
      let needsPasswordUpgrade = false;
      if (!verifiedViaServer) {
        if (!matchedUser.password || typeof matchedUser.password !== 'string') {
          await recordLoginLog({
            userId: matchedUser.id,
            userName: matchedUser.name,
            userEmail: matchedUser.email,
            action: 'LOGIN',
            status: 'FAILED',
            details: 'Login blocked: Authoritative account credentials could not be loaded yet',
          });
          throw new Error(
            'Unable to verify your account credentials right now. Please wait a moment for cloud sync and try again.'
          );
        }
        const pwCheck = await verifyPasswordClient(matchedUser.password, cleanPassword);
        if (pwCheck.needsServerVerify) {
          const srvRes = await safeFetchJson<{
            success: boolean;
            requiresTwoFactor?: boolean;
            user: User;
            token?: string;
          }>('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: identifier.trim(),
              password: password.trim(),
              portal,
              totpCode: totpCode || undefined,
              backupCode: backupCode || undefined,
            }),
          });
          if (srvRes.data?.requiresTwoFactor) {
            throw new TwoFactorRequiredError(
              matchedUser,
              srvRes.error || 'Enter the 6-digit code from Google Authenticator.'
            );
          }
          if (!srvRes.ok || !srvRes.data?.user) {
            await recordLoginLog({
              userId: matchedUser.id,
              userName: matchedUser.name,
              userEmail: matchedUser.email,
              action: 'LOGIN',
              status: 'FAILED',
              details: 'Failed login: Incorrect password provided',
            });
            throw new Error(srvRes.error || 'Incorrect password. Please verify your password and try again.');
          }
          serverIssuedToken = srvRes.data.token || null;
          verifiedViaServer = true;
        } else if (!pwCheck.valid) {
          await recordLoginLog({
            userId: matchedUser.id,
            userName: matchedUser.name,
            userEmail: matchedUser.email,
            action: 'LOGIN',
            status: 'FAILED',
            details: 'Failed login: Incorrect password provided',
          });
          throw new Error('Incorrect password. Please verify your password and try again.');
        } else {
          needsPasswordUpgrade = pwCheck.needsUpgrade;
        }
      }
      if (matchedUser.status === 'inactive') {
        await recordLoginLog({
          userId: matchedUser.id,
          userName: matchedUser.name,
          userEmail: matchedUser.email,
          action: 'LOGIN',
          status: 'FAILED',
          details: 'Login blocked: User account is inactive/suspended',
        });
        throw new Error('This user account has been disabled by an administrator.');
      }

      // Strictly prevent Merchant accounts from signing into the Admin ERP
      if (portal === 'admin' && matchedUser.role === 'merchant') {
        await recordLoginLog({
          userId: matchedUser.id,
          userName: matchedUser.name,
          userEmail: matchedUser.email,
          action: 'LOGIN',
          status: 'FAILED',
          details: 'Login blocked: Merchant account attempted Admin ERP sign-in',
        });
        throw new Error(
          'Merchant accounts cannot access the Admin ERP. Please sign in through the Merchant Portal instead.'
        );
      }

      // Verify Google Authenticator 2FA for internal Admin / Staff accounts whenever enabled in cloud
      const twoFactorCandidate =
        cloudAuthoritativeUser && cloudAuthoritativeUser.totpEnabled && cloudAuthoritativeUser.totpSecret
          ? cloudAuthoritativeUser
          : matchedUser;
      const verifiedUser =
        twoFactorCandidate.role !== 'merchant' &&
        twoFactorCandidate.totpEnabled &&
        twoFactorCandidate.totpSecret
          ? await verifyAndConsumeTwoFactor(twoFactorCandidate, sourceUsers)
          : verifiedViaServer
          ? matchedUser
          : await verifyAndConsumeTwoFactor(matchedUser, sourceUsers);

      // Seamlessly upgrade legacy plaintext passwords to salted PBKDF2-SHA256 hashes on successful login
      if (needsPasswordUpgrade && cleanPassword) {
        try {
          const upgradedHash = await hashPasswordClient(cleanPassword);
          const upgradedUsers = sourceUsers.map((u) =>
            u.id === verifiedUser.id ? { ...u, password: upgradedHash } : u
          );
          usersRef.current = upgradedUsers;
          setUsers(upgradedUsers);
          persistToLocal({ users: upgradedUsers });
          if (hasFirestoreSnapshotRef.current) {
            await syncToCloud({ users: upgradedUsers });
          }
        } catch {}
      }

      // Exchange verified credentials for a short-lived signed server Bearer token (held strictly in memory)
      if (!serverIssuedToken) {
        try {
          const tokenRes = await safeFetchJson<{ token?: string }>('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: identifier.trim(),
              password: password.trim(),
              portal,
              totpCode: totpCode || undefined,
              backupCode: backupCode || undefined,
            }),
          });
          if (tokenRes.ok && tokenRes.data?.token) {
            serverIssuedToken = tokenRes.data.token;
          }
        } catch {}
      }
      setApiAuthToken(serverIssuedToken);

      const safeUser = stripSensitiveAuthSecrets(verifiedUser);

      // Portal access is always open 24/7 for merchants; ordering window & cutoff apply when placing orders
      setCurrentUser(safeUser);
      try {
        if (safeUser.role === 'merchant') {
          localStorage.setItem(USER_KEY, JSON.stringify(safeUser));
          sessionStorage.setItem(USER_KEY, JSON.stringify(safeUser));
        } else {
          localStorage.removeItem(USER_KEY);
          sessionStorage.removeItem(USER_KEY);
        }
      } catch (e) {}
      await recordLoginLog({
        userId: verifiedUser.id,
        userName: verifiedUser.name,
        userEmail: verifiedUser.email,
        action: 'LOGIN',
        status: 'SUCCESS',
        details: verifiedUser.totpEnabled
          ? 'User authenticated with Google Authenticator 2FA'
          : 'User authenticated successfully',
      });
      return safeUser;
    }

    await recordLoginLog({
      userId: 'unknown',
      userName: cleanId || 'Unknown User',
      userEmail: cleanId,
      action: 'LOGIN',
      status: 'FAILED',
      details: 'Failed login: Account not found',
    });
    throw new Error('Invalid username or password. Please verify your login credentials.');
  };

  const enableUserTotp = async (
    userId: string,
    secret: string,
    backupCodeHashes: string[]
  ): Promise<void> => {
    const cleanSecret = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
    if (!cleanSecret || cleanSecret.length < 16) {
      throw new Error('Invalid authenticator setup key.');
    }
    const enrolledAt = new Date().toISOString();
    const baseUsers = usersRef.current.length > 0 ? usersRef.current : users;
    const target = baseUsers.find((u) => u.id === userId);
    if (!target) {
      throw new Error('Account not found.');
    }
    if (target.role === 'merchant') {
      throw new Error('Admin Google Authenticator is reserved for internal ERP accounts.');
    }

    const updatedUsers = baseUsers.map((u) =>
      u.id === userId
        ? {
            ...u,
            totpEnabled: true,
            totpSecret: cleanSecret,
            totpEnrolledAt: enrolledAt,
            totpBackupCodeHashes: Array.isArray(backupCodeHashes) ? backupCodeHashes : [],
          }
        : u
    );

    usersRef.current = updatedUsers;
    setUsers(updatedUsers);
    persistToLocal({ users: updatedUsers });
    await syncToCloud({ users: updatedUsers });

    if (currentUser && currentUser.id === userId) {
      const nextCurrent: User = stripSensitiveAuthSecrets({
        ...currentUser,
        totpEnabled: true,
        totpSecret: cleanSecret,
        totpEnrolledAt: enrolledAt,
      });
      setCurrentUser(nextCurrent);
    }

    await recordLoginLog({
      userId: target.id,
      userName: target.name,
      userEmail: target.email,
      action: 'TOTP_ENABLED',
      status: 'SUCCESS',
      details: `Google Authenticator 2FA enabled for ${target.name} (${target.email})`,
    });
  };

  const disableUserTotp = async (userId: string): Promise<void> => {
    const baseUsers = usersRef.current.length > 0 ? usersRef.current : users;
    const target = baseUsers.find((u) => u.id === userId);
    if (!target) {
      throw new Error('Account not found.');
    }

    const isSelf = currentUser?.id === userId;
    const isAdmin =
      currentUser?.role === 'super_admin' || Boolean(currentUser?.permissions?.manageUsers);
    if (!isSelf && !isAdmin) {
      throw new Error('Only administrators can reset 2-step verification for another account.');
    }

    const updatedUsers = baseUsers.map((u) => {
      if (u.id !== userId) return u;
      const copy = { ...u };
      copy.totpEnabled = false;
      delete copy.totpSecret;
      delete copy.totpEnrolledAt;
      delete copy.totpBackupCodeHashes;
      return copy;
    });

    usersRef.current = updatedUsers;
    setUsers(updatedUsers);
    persistToLocal({ users: updatedUsers });
    await syncToCloud({ users: updatedUsers });

    if (isSelf && currentUser) {
      const nextCurrent: User = stripSensitiveAuthSecrets({
        ...currentUser,
        totpEnabled: false,
      });
      delete nextCurrent.totpEnrolledAt;
      setCurrentUser(nextCurrent);
    }

    await recordLoginLog({
      userId: target.id,
      userName: target.name,
      userEmail: target.email,
      action: 'TOTP_DISABLED',
      status: 'SUCCESS',
      details: isSelf
        ? `Google Authenticator 2FA turned off by ${target.name}`
        : `Google Authenticator 2FA reset by ${currentUser?.name || 'Admin'} for ${target.name}`,
    });
  };

  const registerUserBiometric = async (
    userId: string,
    credential: AdminBiometricCredential
  ): Promise<void> => {
    const baseUsers = usersRef.current.length > 0 ? usersRef.current : users;
    const target = baseUsers.find((u) => u.id === userId);
    if (!target) {
      throw new Error('Account not found.');
    }
    if (target.role === 'merchant') {
      throw new Error('Biometric Admin ERP login is reserved for internal ERP accounts.');
    }

    const existing = Array.isArray(target.biometricCredentials) ? target.biometricCredentials : [];
    const nextCreds = [
      ...existing.filter((c) => c.id !== credential.id),
      credential,
    ];

    const updatedUsers = baseUsers.map((u) =>
      u.id === userId ? { ...u, biometricCredentials: nextCreds } : u
    );
    usersRef.current = updatedUsers;
    setUsers(updatedUsers);
    persistToLocal({ users: updatedUsers });
    await syncToCloud({ users: updatedUsers });

    if (currentUser && currentUser.id === userId) {
      setCurrentUser(
        stripSensitiveAuthSecrets({ ...currentUser, biometricCredentials: nextCreds })
      );
    }

    await recordLoginLog({
      userId: target.id,
      userName: target.name,
      userEmail: target.email,
      action: 'BIOMETRIC_ENABLED',
      status: 'SUCCESS',
      details: `Device biometrics enabled (${credential.label}) for ${target.name}`,
    });
  };

  const removeUserBiometric = async (userId: string, credentialId: string): Promise<void> => {
    const baseUsers = usersRef.current.length > 0 ? usersRef.current : users;
    const target = baseUsers.find((u) => u.id === userId);
    if (!target) {
      throw new Error('Account not found.');
    }
    const isSelf = currentUser?.id === userId;
    const isAdmin =
      currentUser?.role === 'super_admin' || Boolean(currentUser?.permissions?.manageUsers);
    if (!isSelf && !isAdmin) {
      throw new Error('Only administrators can remove biometric devices for another account.');
    }

    const existing = Array.isArray(target.biometricCredentials) ? target.biometricCredentials : [];
    const removed = existing.find((c) => c.id === credentialId);
    const nextCreds = existing.filter((c) => c.id !== credentialId);

    const updatedUsers = baseUsers.map((u) =>
      u.id === userId ? { ...u, biometricCredentials: nextCreds } : u
    );
    usersRef.current = updatedUsers;
    setUsers(updatedUsers);
    persistToLocal({ users: updatedUsers });
    await syncToCloud({ users: updatedUsers });

    clearBiometricHintForUser(userId, credentialId);

    if (isSelf && currentUser) {
      setCurrentUser(
        stripSensitiveAuthSecrets({ ...currentUser, biometricCredentials: nextCreds })
      );
    }

    await recordLoginLog({
      userId: target.id,
      userName: target.name,
      userEmail: target.email,
      action: 'BIOMETRIC_REMOVED',
      status: 'SUCCESS',
      details: `Removed biometric device (${removed?.label || 'device'}) for ${target.name}`,
    });
  };

  const loginWithBiometric = async (
    userId: string,
    credentialId: string,
    options?: { totpCode?: string; backupCode?: string }
  ): Promise<User> => {
    const totpCode = (options?.totpCode || '').trim();
    const backupCode = (options?.backupCode || '').trim();

    let sourceUsers = usersRef.current.length > 0 ? usersRef.current : users;
    let candidate = sourceUsers.find((u) => u.id === userId && !isLegacyDemoUser(u));

    // Fetch live Firestore record so TOTP & biometric revocation are always honored immediately
    try {
      const snap = await getDoc(doc(db, 'erp', 'main'));
      if (snap.exists()) {
        const cloud = snap.data() as Partial<ERPDatabase>;
        if (Array.isArray(cloud.users) && cloud.users.length > 0) {
          sourceUsers = cloud.users;
          const fresh = cloud.users.find((u) => u.id === userId && !isLegacyDemoUser(u));
          if (fresh) candidate = fresh;
        }
      }
    } catch (e) {
      console.warn('Firestore biometric user lookup warning:', e);
    }

    if (!candidate) {
      clearBiometricHintForUser(userId);
      throw new Error('Admin account not found. Please sign in with your username and password.');
    }
    if (candidate.role === 'merchant') {
      throw new Error('Merchant accounts must sign in through the Merchant Portal.');
    }
    if (candidate.status === 'inactive') {
      throw new Error('This user account has been disabled by an administrator.');
    }

    const registeredCreds = Array.isArray(candidate.biometricCredentials)
      ? candidate.biometricCredentials
      : [];
    const matchedCred = registeredCreds.find((c) => c.id === credentialId);
    if (!matchedCred) {
      clearBiometricHintForUser(userId, credentialId);
      throw new Error(
        'This biometric device is no longer authorized. Please sign in with your username and password.'
      );
    }

    // ALWAYS still require Google Authenticator 2FA when enabled on this Admin account!
    let verifiedCandidate = candidate;
    if (candidate.totpEnabled && candidate.totpSecret) {
      if (!totpCode && !backupCode) {
        throw new TwoFactorRequiredError(
          candidate,
          'Biometrics verified — now enter your 6-digit Google Authenticator code.'
        );
      }

      let verified = false;
      let consumedBackupIndex = -1;
      if (totpCode) {
        verified = await verifyTotpToken(candidate.totpSecret, totpCode);
      } else if (backupCode) {
        const backupRes = await verifyBackupRecoveryCode(
          backupCode,
          Array.isArray(candidate.totpBackupCodeHashes) ? candidate.totpBackupCodeHashes : []
        );
        verified = backupRes.valid;
        consumedBackupIndex = backupRes.matchedIndex;
      }

      if (!verified) {
        await recordLoginLog({
          userId: candidate.id,
          userName: candidate.name,
          userEmail: candidate.email,
          action: 'TOTP_FAILED',
          status: 'FAILED',
          details: backupCode
            ? 'Biometric + recovery code failed: Invalid recovery code'
            : 'Biometric + Google Authenticator failed: Invalid or expired code',
        });
        throw new TwoFactorRequiredError(
          candidate,
          backupCode
            ? 'That recovery code is invalid or was already used.'
            : 'Invalid or expired 6-digit code. Check Google Authenticator and try again.'
        );
      }

      if (consumedBackupIndex >= 0 && Array.isArray(candidate.totpBackupCodeHashes)) {
        verifiedCandidate = {
          ...candidate,
          totpBackupCodeHashes: candidate.totpBackupCodeHashes.filter(
            (_, idx) => idx !== consumedBackupIndex
          ),
        };
      }
    }

    const nowIso = new Date().toISOString();
    const updatedCreds = registeredCreds.map((c) =>
      c.id === credentialId ? { ...c, lastUsedAt: nowIso } : c
    );
    const updatedUserRecord: User = {
      ...verifiedCandidate,
      biometricCredentials: updatedCreds,
      lastLogin: nowIso,
    };

    const updatedUsers = sourceUsers.map((u) => (u.id === candidate!.id ? updatedUserRecord : u));
    usersRef.current = updatedUsers;
    setUsers(updatedUsers);
    persistToLocal({ users: updatedUsers });
    if (hasFirestoreSnapshotRef.current) {
      await syncToCloud({ users: updatedUsers });
    }

    // Refresh non-secret device hint metadata
    saveBiometricHint({
      userId: updatedUserRecord.id,
      name: updatedUserRecord.name,
      email: updatedUserRecord.email,
      rpId: matchedCred.rpId || window.location.hostname,
      credentialIds: updatedCreds.map((c) => c.id),
    });

    const safeUser = stripSensitiveAuthSecrets(updatedUserRecord);
    setCurrentUser(safeUser);
    try {
      localStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch {}

    await recordLoginLog({
      userId: updatedUserRecord.id,
      userName: updatedUserRecord.name,
      userEmail: updatedUserRecord.email,
      action: 'LOGIN',
      status: 'SUCCESS',
      details: updatedUserRecord.totpEnabled
        ? `Authenticated via ${matchedCred.label} + Google Authenticator 2FA`
        : `Authenticated via ${matchedCred.label}`,
    });

    return safeUser;
  };

  const logout = () => {
    if (currentUser) {
      recordLoginLog({
        userId: currentUser.id,
        userName: currentUser.name,
        userEmail: currentUser.email,
        action: 'LOGOUT',
        status: 'SUCCESS',
        details: 'User logged out of session',
      });
    }
    clearApiAuthToken();
    setCurrentUser(null);
    try {
      localStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch (e) {}
  };

  const resetUserPassword = async (userId: string, newPassword: string): Promise<void> => {
    if (!currentUser || (currentUser.role !== 'super_admin' && !currentUser.permissions?.manageUsers)) {
      throw new Error('Only administrators can reset user passwords.');
    }
    const target = users.find((u) => u.id === userId);
    if (!target) throw new Error('User not found.');
    await updateUser(userId, { password: newPassword });
    await recordLoginLog({
      userId: currentUser.id,
      userName: currentUser.name,
      userEmail: currentUser.email,
      action: 'PASSWORD_RESET',
      status: 'SUCCESS',
      details: `Password reset for user ${target.name} (${target.email})`,
    });
  };

  // Lock & Unlock Screen (no hardcoded fallback PIN)
  const lockApp = () => setIsLocked(true);
  const unlockApp = (pin: string) => {
    const configuredPin = (company.pinCode || '').trim();
    if (configuredPin && pin.trim() === configuredPin) {
      setIsLocked(false);
      return true;
    }
    return false;
  };

  // User Management
  const createUser = async (data: Partial<User>): Promise<User> => {
    if (!currentUser) {
      console.error('[UserRegistration Error] User registration rejected: No active administrator session.');
      throw new Error('You must be signed in to create new users.');
    }

    const cleanEmail = (data.email || '').trim().toLowerCase();
    const cleanUsername = data.username ? data.username.trim().toLowerCase() : cleanEmail.split('@')[0];

    console.log('[UserRegistration] Initiating user account creation:', {
      name: data.name,
      email: cleanEmail,
      username: cleanUsername,
      role: data.role || 'sales',
      adminUser: currentUser.email,
    });

    if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      console.error(`[UserRegistration Error] Email collision detected: ${cleanEmail}`);
      throw new Error('A user with this email address already exists.');
    }

    if (cleanUsername && users.some((u) => u.username && u.username.toLowerCase() === cleanUsername)) {
      console.error(`[UserRegistration Error] Username collision detected: ${cleanUsername}`);
      throw new Error(`A user with username "${cleanUsername}" already exists.`);
    }

    const resolvedMerchantAccessLevel: 'ceo' | 'staff' | undefined =
      (data.role || 'sales') === 'merchant'
        ? data.merchantAccessLevel === 'staff'
          ? 'staff'
          : 'ceo'
        : undefined;

    const rawPassword = data.password?.trim() || generateRandomPassword();
    const hashedPassword = await hashPasswordClient(rawPassword);

    const newUser: User = {
      id: 'usr_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      name: data.name || 'Team Member',
      email: cleanEmail,
      username: cleanUsername,
      password: hashedPassword,
      role: data.role || 'sales',
      merchantAccessLevel: resolvedMerchantAccessLevel,
      linkedCeoUserId:
        resolvedMerchantAccessLevel === 'staff' && data.linkedCeoUserId
          ? data.linkedCeoUserId
          : undefined,
      branch: data.branch || undefined,
      merchantStoreName: data.merchantStoreName || undefined,
      merchantPhone: data.merchantPhone || undefined,
      customerId: data.customerId || undefined,
      customerName: data.customerName || undefined,
      bypassLoginHours: data.bypassLoginHours,
      allowedLoginStart: data.allowedLoginStart || undefined,
      allowedLoginEnd: data.allowedLoginEnd || undefined,
      customMoqUnits: data.customMoqUnits !== undefined ? Number(data.customMoqUnits) : undefined,
      customMinOrderValue: data.customMinOrderValue !== undefined ? Number(data.customMinOrderValue) : undefined,
      outstandingOrderBlockLimit:
        data.outstandingOrderBlockLimit !== undefined
          ? Math.max(0, Number(data.outstandingOrderBlockLimit) || 0)
          : undefined,
      specialRates: data.specialRates,
      specialDiscountPercent:
        data.specialDiscountPercent !== undefined ? Number(data.specialDiscountPercent) : undefined,
      permissions: data.permissions || (data.role === 'merchant' ? {
        manageUsers: false,
        invoices: resolvedMerchantAccessLevel !== 'staff',
        deliveryNotes: false,
        quotations: false,
        payments: false,
        customers: false,
        catalog: true,
        stock: false,
        payroll: false,
        accounting: false,
        merchants: false,
        merchantControls: false,
        reports: false,
        crmLeads: false,
        databaseExplorer: false,
        companySettings: false,
      } : {
        manageUsers: data.role === 'super_admin',
        invoices: true,
        deliveryNotes: true,
        quotations: true,
        payments: true,
        customers: true,
        catalog: true,
        stock: true,
        payroll: data.role === 'super_admin',
        accounting: data.role === 'super_admin' || data.role === 'accountant',
        merchants: data.role === 'super_admin',
        merchantControls: data.role === 'super_admin',
        reports: data.role === 'super_admin' || data.role === 'accountant',
        crmLeads: true,
        databaseExplorer: data.role === 'super_admin',
        companySettings: data.role === 'super_admin',
      }),
      status: data.status || 'active',
      createdAt: new Date().toISOString(),
    };

    const currentUsers = usersRef.current;
    console.log('[UserRegistration] New user account object assembled. Updating local cache & Cloud Firestore:', newUser.id);
    const nextUsers = [...currentUsers, newUser];
    usersRef.current = nextUsers;
    setUsers(nextUsers);
    persistToLocal({ users: nextUsers });
    await syncToCloud({ users: nextUsers });
    console.log('[UserRegistration] New user account successfully persisted to cloud:', newUser.name, `(${newUser.email})`);

    void dispatchAppPushEvent({
      audience: 'admin',
      eventType: 'new_registration',
      title: `New ${newUser.role === 'merchant' ? (resolvedMerchantAccessLevel === 'staff' ? 'Merchant Staff' : 'Merchant Accounts Team') : 'User'} Registration`,
      body: `${newUser.name}${newUser.merchantStoreName ? ` (${newUser.merchantStoreName})` : ''} joined as ${
        newUser.role === 'merchant'
          ? resolvedMerchantAccessLevel === 'staff'
            ? 'merchant staff (ordering only)'
            : 'merchant accounts team (full access)'
          : newUser.role.replace('_', ' ')
      }.`,
      url: newUser.role === 'merchant' ? '/?view=admin&module=merchants' : '/?view=admin&module=users',
      tag: `reg-${newUser.id}`,
    });

    return newUser;
  };

  const updateUser = async (id: string, data: Partial<User>): Promise<User> => {
    if (!currentUser) {
      console.error('[UserManagement Error] Update rejected: No active administrator session.');
      throw new Error('You must be signed in to update users.');
    }

    console.log('[UserManagement] Updating user account id:', id, data);

    const hashedPasswordUpdate =
      typeof data.password === 'string' && data.password.trim()
        ? await hashPasswordClient(data.password.trim())
        : undefined;

    let updatedResult: User | null = null;
    const nextUsers = usersRef.current.map((u) => {
      if (u.id === id) {
        const nextRole = data.role !== undefined ? data.role : u.role;
        const nextAccessLevel: 'ceo' | 'staff' | undefined =
          nextRole === 'merchant'
            ? data.merchantAccessLevel !== undefined
              ? data.merchantAccessLevel === 'staff'
                ? 'staff'
                : 'ceo'
              : u.merchantAccessLevel || 'ceo'
            : undefined;
        const mod: User = {
          ...u,
          ...data,
          ...(hashedPasswordUpdate !== undefined ? { password: hashedPasswordUpdate } : {}),
          role: nextRole,
          merchantAccessLevel: nextAccessLevel,
          linkedCeoUserId:
            nextAccessLevel === 'staff'
              ? data.linkedCeoUserId !== undefined
                ? data.linkedCeoUserId
                : u.linkedCeoUserId
              : undefined,
        };
        if (nextRole === 'merchant' && mod.permissions) {
          mod.permissions = {
            ...mod.permissions,
            invoices: nextAccessLevel !== 'staff',
          };
        }
        updatedResult = mod;
        return mod;
      }
      return u;
    });

    usersRef.current = nextUsers;
    setUsers(nextUsers);
    persistToLocal({ users: nextUsers });
    await syncToCloud({ users: nextUsers });
    console.log('[UserManagement] User account updated and persisted to cloud:', id);

    if (currentUser?.id === id && updatedResult) {
      setCurrentUser(updatedResult);
    }

    return updatedResult || (data as User);
  };

  const deleteUser = async (id: string): Promise<void> => {
    if (!currentUser) {
      console.error('[UserManagement Error] Delete rejected: No active administrator session.');
      throw new Error('You must be signed in to delete users.');
    }

    console.log('[UserManagement] Deleting user account id:', id);
    const nextUsers = usersRef.current.filter((u) => u.id !== id);
    usersRef.current = nextUsers;
    setUsers(nextUsers);
    persistToLocal({ users: nextUsers });
    await syncToCloud({ users: nextUsers });
    console.log('[UserManagement] User account removed and persisted to cloud:', id);
  };

  // Company & Business Settings
  const updateCompany = async (data: Partial<CompanySettings>) => {
    const updated = { ...company, ...data };
    setCompany(updated);
    persistToLocal({ company: updated });
    await syncToCloud({ company: updated });
  };

  const updateMerchantSettings = async (
    data: Partial<MerchantPortalSettings>
  ): Promise<MerchantPortalSettings> => {
    const updated: MerchantPortalSettings = {
      ...normalizeMerchantSettings({ ...merchantSettingsRef.current, ...data }),
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || 'Administrator',
    };
    merchantSettingsRef.current = updated;
    setMerchantSettings(updated);
    persistToLocal({ merchantSettings: updated });
    safeFetchJson('/api/merchant-settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    }).catch(() => {});
    await syncToCloud({ merchantSettings: updated });
    return updated;
  };

  const businessSettings: BusinessSettings = {
    businessName: company.companyName || 'Savouré (Pty) Ltd',
    tagline: company.tradingName || 'A Taste of Tradition',
    logo: company.logoUrl || '/images/savoure/savoure-logo.png',
    phone: company.phone || '061 364 5712',
    email: company.email || 'info@savoure.co.za',
    website: company.website || 'https://savoure.co.za',
    address: company.address || '',
    vatNumber: company.vatNumber || '',
    registrationNumber: company.registrationNumber || '',
    bankName: company.bankName || 'First National Bank (FNB)',
    accountHolder: company.accountHolder || 'Savouré (Pty) Ltd',
    accountNumber: company.accountNumber || '62983104821',
    branchCode: company.branchCode || '250655',
    currency: company.currency || 'R',
    paymentTerms: company.defaultPaymentTerms || 'Strictly 30 days from invoice date. Please use your invoice number as EFT payment reference.',
    invoicePrefix: company.invoicePrefix || 'INV-',
    footerText: company.footerText || 'Thank you for choosing Savouré. Premium flatbreads & artisanal pastries.',
    swiftCode: company.swiftCode || 'FIRNZAJJ',
    vatRate: (company.vatNumber && company.vatNumber.trim() !== '') ? (company.vatRate ?? 15) : 0,
    pinCode: company.pinCode || '',
  };

  const updateBusinessSettings = async (data: Partial<BusinessSettings>) => {
    const updatedCompany: CompanySettings = {
      ...company,
      companyName: data.businessName !== undefined ? data.businessName : company.companyName,
      tradingName: data.tagline !== undefined ? data.tagline : company.tradingName,
      logoUrl: data.logo !== undefined ? data.logo : company.logoUrl,
      phone: data.phone !== undefined ? data.phone : company.phone,
      email: data.email !== undefined ? data.email : company.email,
      website: data.website !== undefined ? data.website : company.website,
      address: data.address !== undefined ? data.address : company.address,
      vatNumber: data.vatNumber !== undefined ? data.vatNumber : company.vatNumber,
      registrationNumber: data.registrationNumber !== undefined ? data.registrationNumber : company.registrationNumber,
      bankName: data.bankName !== undefined ? data.bankName : company.bankName,
      accountHolder: data.accountHolder !== undefined ? data.accountHolder : company.accountHolder,
      accountNumber: data.accountNumber !== undefined ? data.accountNumber : company.accountNumber,
      branchCode: data.branchCode !== undefined ? data.branchCode : company.branchCode,
      currency: data.currency !== undefined ? data.currency : company.currency,
      defaultPaymentTerms: data.paymentTerms !== undefined ? data.paymentTerms : company.defaultPaymentTerms,
      invoicePrefix: data.invoicePrefix !== undefined ? data.invoicePrefix : company.invoicePrefix,
      footerText: data.footerText !== undefined ? data.footerText : company.footerText,
      swiftCode: data.swiftCode !== undefined ? data.swiftCode : company.swiftCode,
      vatRate: data.vatRate !== undefined ? data.vatRate : company.vatRate,
      pinCode: data.pinCode !== undefined ? data.pinCode : company.pinCode,
    };
    setCompany(updatedCompany);
    persistToLocal({ company: updatedCompany });
    await syncToCloud({ company: updatedCompany });
  };

  const getNextInvoiceNumber = useCallback(() => {
    const prefix = company.invoicePrefix || 'INV-';
    let maxNum = 0;
    for (const inv of invoices) {
      if (inv.invoiceNumber) {
        const match = inv.invoiceNumber.match(/\d+$/);
        if (match) {
          const num = parseInt(match[0], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    }
    const nextNum = maxNum + 1;
    return `${prefix}${String(nextNum).padStart(4, '0')}`;
  }, [company.invoicePrefix, invoices]);

  // Customer Management
  const createCustomer = async (data: Partial<Customer>): Promise<Customer> => {
    const newCust: Customer = {
      id: 'cust_' + Date.now(),
      registeredName: data.registeredName || '',
      tradingName: data.tradingName || data.registeredName || '',
      accountCode: data.accountCode || `ACC-${String(customers.length + 1).padStart(3, '0')}`,
      registrationNumber: data.registrationNumber || '',
      vatNumber: data.vatNumber || '',
      primaryEmail: data.primaryEmail || '',
      primaryPhone: data.primaryPhone || '',
      primaryContact: data.primaryContact || '',
      creditLimit: Number(data.creditLimit) || 50000,
      paymentTermsDays:
        data.paymentTermsDays !== undefined &&
        data.paymentTermsDays !== null &&
        String(data.paymentTermsDays).trim() !== ''
          ? Math.max(0, Math.round(Number(data.paymentTermsDays) || 0))
          : 30,
      branches: data.branches || [],
      documents: data.documents || [],
      specialRates: data.specialRates,
      specialDiscountPercent:
        data.specialDiscountPercent !== undefined ? Number(data.specialDiscountPercent) : undefined,
      notes: data.notes || '',
      createdAt: new Date().toISOString(),
    };

    const nextCustomers = [newCust, ...customers];
    setCustomers(nextCustomers);
    persistToLocal({ customers: nextCustomers });
    await syncToCloud({ customers: nextCustomers });

    return newCust;
  };

  const updateCustomer = async (id: string, data: Partial<Customer>): Promise<Customer> => {
    let resCust: Customer | null = null;
    const nextCustomers = customers.map((c) => {
      if (c.id === id) {
        const mod = { ...c, ...data };
        resCust = mod;
        return mod;
      }
      return c;
    });

    setCustomers(nextCustomers);
    persistToLocal({ customers: nextCustomers });
    await syncToCloud({ customers: nextCustomers });

    return resCust || (data as Customer);
  };

  const deleteCustomer = async (id: string) => {
    const nextCustomers = customers.filter((c) => c.id !== id);
    setCustomers(nextCustomers);
    persistToLocal({ customers: nextCustomers });
    await syncToCloud({ customers: nextCustomers });
  };

  // Products (Saves to Google Cloud Firestore immediately so it appears on phone & laptop)
  const createProduct = async (data: Partial<Product>): Promise<Product> => {
    const cleanCategory = (data.category || '').trim();
    const newProd: Product = {
      id: 'prod_' + Date.now(),
      sku: data.sku || `SKU-${String(products.length + 1).padStart(3, '0')}`,
      name: data.name || '',
      category: cleanCategory,
      packSize: data.packSize || 'Single / Each',
      physicalSize: data.physicalSize || 'Standard',
      unitPrice: Number(data.unitPrice) || 0,
      retailPrice:
        data.retailPrice !== undefined && data.retailPrice !== null && Number.isFinite(Number(data.retailPrice)) && Number(data.retailPrice) > 0
          ? Math.round(Number(data.retailPrice) * 100) / 100
          : undefined,
      costPrice: Number(data.costPrice) || 0,
      vatApplicable: data.vatApplicable !== undefined ? data.vatApplicable : true,
      stockOnHand: Number(data.stockOnHand) || 0,
      barcode: data.barcode || undefined,
      showcase: data.showcase !== undefined ? data.showcase : true,
      description: data.description || '',
      badge: data.badge || '',
      packagingType: data.packagingType || 'dozen',
      moq: data.moq !== undefined ? Math.max(0, Number(data.moq) || 0) : undefined,
    };

    const nextProducts = [newProd, ...productsRef.current];
    let nextCats = categories;
    if (cleanCategory && !categories.some((c) => c.toLowerCase() === cleanCategory.toLowerCase())) {
      nextCats = [...categories, cleanCategory];
      setCategories(nextCats);
    }

    productsRef.current = nextProducts;
    setProducts(nextProducts);
    persistToLocal({ products: nextProducts, categories: nextCats });
    await syncToCloud({ products: nextProducts, categories: nextCats });

    return newProd;
  };

  const bulkCreateProducts = async (items: Partial<Product>[]): Promise<Product[]> => {
    const validItems = (items || []).filter((item) => Boolean(item?.name?.trim()));
    if (validItems.length === 0) return [];

    const existingCount = productsRef.current.length;
    const baseTime = Date.now();
    const created: Product[] = validItems.map((data, idx) => {
      const cleanCategory = (data.category || '').trim() || 'General';
      const sku =
        (data.sku || '').trim() ||
        `SKU-${String(existingCount + idx + 1).padStart(3, '0')}`;
      return {
        id: `prod_${baseTime}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        sku,
        name: (data.name || '').trim(),
        category: cleanCategory,
        packSize: (data.packSize || '').trim() || 'Pack of 12 (1 Dozen)',
        physicalSize: (data.physicalSize || '').trim() || 'Standard',
        unitPrice: Math.max(0, Number(data.unitPrice) || 0),
        retailPrice:
          data.retailPrice !== undefined && data.retailPrice !== null && Number.isFinite(Number(data.retailPrice)) && Number(data.retailPrice) > 0
            ? Math.round(Number(data.retailPrice) * 100) / 100
            : undefined,
        costPrice: Math.max(0, Number(data.costPrice) || 0),
        vatApplicable: data.vatApplicable !== undefined ? data.vatApplicable : true,
        stockOnHand: Math.max(0, Number(data.stockOnHand) || 0),
        barcode: (data.barcode || '').trim() || undefined,
        showcase: data.showcase !== undefined ? data.showcase : true,
        description: (data.description || '').trim(),
        badge: (data.badge || '').trim(),
        packagingType: data.packagingType || 'dozen',
        moq: data.moq !== undefined && Number(data.moq) > 0 ? Math.max(0, Number(data.moq)) : undefined,
      };
    });

    const nextProducts = [...created, ...productsRef.current];
    const nextCats = [...categories];
    for (const prod of created) {
      if (prod.category && !nextCats.some((c) => c.toLowerCase() === prod.category.toLowerCase())) {
        nextCats.push(prod.category);
      }
    }

    productsRef.current = nextProducts;
    setProducts(nextProducts);
    setCategories(nextCats);
    persistToLocal({ products: nextProducts, categories: nextCats });
    await syncToCloud({ products: nextProducts, categories: nextCats });

    return created;
  };

  const updateProduct = async (id: string, data: Partial<Product>): Promise<Product> => {
    let resProd: Product | null = null;
    const nextProducts = productsRef.current.map((p) => {
      if (p.id === id) {
        const mod = { ...p, ...data };
        resProd = mod;
        return mod;
      }
      return p;
    });

    productsRef.current = nextProducts;
    setProducts(nextProducts);
    persistToLocal({ products: nextProducts });
    await syncToCloud({ products: nextProducts });

    return resProd || (data as Product);
  };

  const toggleProductShowcase = async (id: string): Promise<boolean> => {
    let newState = false;
    const nextProducts = productsRef.current.map((p) => {
      if (p.id === id) {
        newState = p.showcase === false ? true : false;
        return { ...p, showcase: newState };
      }
      return p;
    });

    productsRef.current = nextProducts;
    setProducts(nextProducts);
    persistToLocal({ products: nextProducts });
    await syncToCloud({ products: nextProducts });
    return newState;
  };

  const deleteProduct = async (id: string) => {
    const nextProducts = productsRef.current.filter((p) => p.id !== id);
    productsRef.current = nextProducts;
    setProducts(nextProducts);
    persistToLocal({ products: nextProducts });
    await syncToCloud({ products: nextProducts });
  };

  // Custom Categories
  const createCategory = async (name: string): Promise<string[]> => {
    const clean = name.trim();
    let nextCats = categories;
    if (clean && !categories.includes(clean)) {
      nextCats = [...categories, clean];
      setCategories(nextCats);
      persistToLocal({ categories: nextCats });
      await syncToCloud({ categories: nextCats });
    }
    return nextCats;
  };

  const deleteCategory = async (name: string): Promise<string[]> => {
    const updated = categories.filter((c) => c !== name);
    setCategories(updated);
    persistToLocal({ categories: updated });
    await syncToCloud({ categories: updated });
    return updated;
  };

  // Invoices
  const createInvoice = async (data: any): Promise<Invoice> => {
    const isVatReg = Boolean(company.vatNumber && company.vatNumber.trim() !== '');
    const items = data.items || [];
    const subtotal = data.subtotal !== undefined
      ? Number(data.subtotal)
      : items.reduce((acc: number, item: any) => acc + (Number(item.totalPrice) || (Number(item.quantity) * Number(item.unitPrice)) || Number(item.subtotal) || 0), 0);
    const discountPercent = data.discount !== undefined ? Number(data.discount) : (Number(data.discountPercent) || 0);
    const discountTotal = data.discountTotal !== undefined
      ? Number(data.discountTotal)
      : (subtotal * (discountPercent / 100));
    const effectiveVatRate = isVatReg ? (data.vatRate !== undefined ? Number(data.vatRate) : (company.vatRate ?? 15)) : 0;
    const vatTotal = isVatReg
      ? (data.vatTotal !== undefined ? Number(data.vatTotal) : ((subtotal - discountTotal) * (effectiveVatRate / 100)))
      : 0;
    const grandTotal = data.grandTotal !== undefined
      ? Number(data.grandTotal)
      : Math.round((subtotal - discountTotal + vatTotal) * 100) / 100;
    const amountPaid = Number(data.amountPaid) || 0;
    const balanceDue = Math.max(0, Math.round((grandTotal - amountPaid) * 100) / 100);

    let status = data.status || 'Draft';
    if (amountPaid >= grandTotal && grandTotal > 0) status = 'Paid';
    else if (amountPaid > 0 && amountPaid < grandTotal) status = 'Partial';

    // Auto-detect customer and linked merchant user
    const targetCustId = data.customerId;
    const targetCustName = data.customerName || data.name;
    const targetTradingName = data.customerTradingName || data.company;
    const targetMerchantId = data.merchantId;

    // Search for customer record
    const custObj = customers.find((c) =>
      (targetCustId && targetCustId !== 'cust_temp' && c.id === targetCustId) ||
      (targetCustName && (
        c.registeredName.toLowerCase() === targetCustName.toLowerCase() ||
        c.tradingName.toLowerCase() === targetCustName.toLowerCase()
      )) ||
      (targetTradingName && (
        c.registeredName.toLowerCase() === targetTradingName.toLowerCase() ||
        c.tradingName.toLowerCase() === targetTradingName.toLowerCase()
      ))
    );

    // Search for merchant user
    const linkedMerchant = users.find((u) =>
      u.role === 'merchant' && (
        (targetMerchantId && u.id === targetMerchantId) ||
        (custObj && (u.customerId === custObj.id || u.id === custObj.id)) ||
        (targetCustId && targetCustId !== 'cust_temp' && (u.customerId === targetCustId || u.id === targetCustId)) ||
        (targetCustName && (
          (u.merchantStoreName && u.merchantStoreName.toLowerCase() === targetCustName.toLowerCase()) ||
          (u.customerName && u.customerName.toLowerCase() === targetCustName.toLowerCase()) ||
          (u.name && u.name.toLowerCase() === targetCustName.toLowerCase())
        )) ||
        (targetTradingName && (
          (u.merchantStoreName && u.merchantStoreName.toLowerCase() === targetTradingName.toLowerCase()) ||
          (u.customerName && u.customerName.toLowerCase() === targetTradingName.toLowerCase())
        ))
      )
    );

    const branchName = data.branchName || data.branch || custObj?.branches?.[0]?.branchName || linkedMerchant?.branch || (currentUser?.role === 'merchant' ? currentUser.branch : 'Main Branch');
    const branchId = data.branchId || custObj?.branches?.[0]?.id || branchName;
    const merchantId = data.merchantId || linkedMerchant?.id || (currentUser?.role === 'merchant' ? currentUser.id : undefined);
    const merchantName = data.merchantName || linkedMerchant?.merchantStoreName || linkedMerchant?.name || (currentUser?.role === 'merchant' ? (currentUser.merchantStoreName || currentUser.name) : undefined);
    const merchantEmail = data.merchantEmail || linkedMerchant?.email || (currentUser?.role === 'merchant' ? currentUser.email : undefined);

    const resolvedCustId = custObj?.id || (targetCustId && targetCustId !== 'cust_temp' ? targetCustId : null) || linkedMerchant?.customerId || linkedMerchant?.id || (currentUser?.role === 'merchant' ? (currentUser.customerId || currentUser.id) : 'cust_' + Date.now());
    const resolvedCustName = targetCustName || custObj?.registeredName || linkedMerchant?.merchantStoreName || linkedMerchant?.name || (currentUser?.role === 'merchant' ? (currentUser.merchantStoreName || currentUser.name) : 'Direct Client');
    const resolvedTradingName = targetTradingName || custObj?.tradingName || linkedMerchant?.merchantStoreName || resolvedCustName;

    const resolvedIssueDate = data.issueDate || data.date || new Date().toISOString().split('T')[0];
    const resolvedTermsDays = resolveAccountPaymentTermsDays(linkedMerchant, custObj);
    const resolvedDueDate =
      data.dueDate !== undefined && data.dueDate !== null && String(data.dueDate).trim() !== ''
        ? isNoDueDate(data.dueDate)
          ? NO_DUE_DATE_VALUE
          : String(data.dueDate).trim()
        : computeDueDateFromTerms(resolvedIssueDate, resolvedTermsDays);

    const newInv: Invoice = {
      id: data.id || 'inv_' + Date.now(),
      invoiceNumber: data.invoiceNumber || `INV-${new Date().getFullYear()}-${String(invoices.length + 1).padStart(4, '0')}`,
      customerId: resolvedCustId,
      customerName: resolvedCustName,
      customerTradingName: resolvedTradingName,
      branchId,
      branchName,
      branch: branchName,
      merchantId,
      merchantName,
      merchantEmail,
      deliveryAddress: data.deliveryAddress || custObj?.branches?.[0]?.deliveryAddress || '',
      customerVat: data.customerVat || custObj?.vatNumber || '',
      issueDate: resolvedIssueDate,
      dueDate: resolvedDueDate,
      items,
      subtotal: Math.round(subtotal * 100) / 100,
      discount: discountPercent,
      discountTotal: Math.round(discountTotal * 100) / 100,
      vatRate: effectiveVatRate,
      vatTotal: Math.round(vatTotal * 100) / 100,
      grandTotal: Math.round(grandTotal * 100) / 100,
      amountPaid: Math.round(amountPaid * 100) / 100,
      balanceDue: Math.round(balanceDue * 100) / 100,
      status,
      notes: data.notes || '',
      paymentReference: data.paymentReference || data.invoiceNumber,
      createdAt: new Date().toISOString(),
      createdBy: currentUser?.name || 'Administrator',
    };

    // Auto-generate linked Delivery Note so invoices and delivery notes are immediately connected & findable
    let nextDeliveryNotes = deliveryNotes;
    if (data.autoGenerateDeliveryNote !== false) {
      const dnNumber = `DN-${new Date().getFullYear()}-${String(deliveryNotes.length + 1).padStart(4, '0')}`;
      const newDn: DeliveryNote = {
        id: 'dn_' + Date.now(),
        deliveryNoteNumber: dnNumber,
        invoiceId: newInv.id,
        invoiceNumber: newInv.invoiceNumber,
        customerId: newInv.customerId,
        customerName: newInv.customerName,
        branchId: newInv.branchId,
        branchName: newInv.branchName || 'Main Branch',
        merchantId: newInv.merchantId,
        merchantName: newInv.merchantName,
        merchantEmail: newInv.merchantEmail,
        deliveryAddress: newInv.deliveryAddress,
        recipientName: data.recipientName || data.contactPerson || newInv.customerName,
        recipientPhone: data.recipientPhone || data.customerPhone || '',
        driverName: data.driverName || 'Dispatch Driver',
        vehicleReg: data.vehicleReg || 'ND 829-102',
        dispatchDate: new Date().toISOString(),
        specialInstructions: data.specialInstructions || 'Handle with care. Return delivery crates upon dropoff.',
        items: items.map((it: any) => ({
          id: 'dn_it_' + Math.random().toString(36).substring(2, 7),
          sku: it.sku || '',
          description: it.description || it.name || 'Artisanal item',
          packSize: it.packSize || 'Standard',
          quantityOrdered: Number(it.quantity) || 0,
          quantityDelivered: Number(it.quantity) || 0,
        })),
        status: data.deliveryStatus || (newInv.status === 'Draft' ? 'Draft' : 'In Transit'),
        notes: `Linked to Tax Invoice ${newInv.invoiceNumber}`,
        createdAt: new Date().toISOString(),
      };
      newInv.linkedDeliveryNoteId = newDn.id;
      nextDeliveryNotes = [newDn, ...deliveryNotes];
      setDeliveryNotes(nextDeliveryNotes);
      persistToLocal({ deliveryNotes: nextDeliveryNotes });
    }

    const nextInvoices = [newInv, ...invoices];
    setInvoices(nextInvoices);
    persistToLocal({ invoices: nextInvoices });
    await syncToCloud({ invoices: nextInvoices, deliveryNotes: nextDeliveryNotes });

    // Send personalised Client Push Notification strictly to CEO / Full-Access merchant accounts (never Staff-only logins)
    {
      const ceoTargetIds: string[] = [];
      const ceoTargetEmails: string[] = [];
      const directUser = newInv.merchantId
        ? usersRef.current.find((u) => u.id === newInv.merchantId)
        : undefined;
      if (directUser && directUser.merchantAccessLevel !== 'staff') {
        ceoTargetIds.push(directUser.id);
        if (directUser.email) ceoTargetEmails.push(directUser.email);
      } else if (!directUser && newInv.merchantId) {
        ceoTargetIds.push(newInv.merchantId);
        if (newInv.merchantEmail) ceoTargetEmails.push(newInv.merchantEmail);
      }
      usersRef.current.forEach((u) => {
        if (u.role !== 'merchant' || u.merchantAccessLevel === 'staff') return;
        const matchId = newInv.customerId && (u.customerId === newInv.customerId || u.id === newInv.customerId);
        const matchName =
          newInv.customerName &&
          ((u.merchantStoreName && u.merchantStoreName.toLowerCase() === newInv.customerName.toLowerCase()) ||
            (u.customerName && u.customerName.toLowerCase() === newInv.customerName.toLowerCase()));
        if (matchId || matchName) {
          if (!ceoTargetIds.includes(u.id)) ceoTargetIds.push(u.id);
          if (u.email && !ceoTargetEmails.includes(u.email)) ceoTargetEmails.push(u.email);
        }
      });
      if (ceoTargetIds.length > 0 || ceoTargetEmails.length > 0) {
        void dispatchAppPushEvent({
          audience: 'client',
          eventType: 'invoices',
          title: `New Invoice ${newInv.invoiceNumber}`,
          body: isNoDueDate(newInv.dueDate)
            ? `Tax invoice for ${company.currency || 'R'}${newInv.grandTotal.toFixed(2)} issued. Tap to view.`
            : `Tax invoice for ${company.currency || 'R'}${newInv.grandTotal.toFixed(2)} issued (due ${newInv.dueDate}). Tap to view.`,
          url: '/?view=merchant&tab=invoices',
          tag: `inv-${newInv.id}`,
          targetUserIds: ceoTargetIds.length > 0 ? ceoTargetIds : undefined,
          targetEmails: ceoTargetEmails.length > 0 ? ceoTargetEmails : undefined,
        });
      }
    }

    try {
      safeFetchJson('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newInv),
      }).catch(() => {});
    } catch {}

    return newInv;
  };

  const updateInvoice = async (id: string, data: any): Promise<Invoice> => {
    const isVatReg = Boolean(company.vatNumber && company.vatNumber.trim() !== '');
    let resInv: Invoice | null = null;
    let nextDeliveryNotes = deliveryNotes;

    const nextInvoices = invoices.map((inv) => {
      if (inv.id !== id) return inv;

      const items = data.items !== undefined ? data.items : (inv.items || []);
      const subtotal = data.subtotal !== undefined
        ? Number(data.subtotal)
        : items.reduce((acc: number, item: any) => acc + (Number(item.totalPrice) || (Number(item.quantity) * Number(item.unitPrice)) || Number(item.subtotal) || 0), 0);
      const discountPercent = data.discount !== undefined ? Number(data.discount) : (Number(data.discountPercent) || inv.discount || 0);
      const discountTotal = data.discountTotal !== undefined
        ? Number(data.discountTotal)
        : (subtotal * (discountPercent / 100));
      const effectiveVatRate = isVatReg ? (data.vatRate !== undefined ? Number(data.vatRate) : (inv.vatRate !== undefined ? inv.vatRate : (company.vatRate ?? 15))) : 0;
      const vatTotal = isVatReg
        ? (data.vatTotal !== undefined ? Number(data.vatTotal) : ((subtotal - discountTotal) * (effectiveVatRate / 100)))
        : 0;
      const grandTotal = data.grandTotal !== undefined
        ? Number(data.grandTotal)
        : Math.round((subtotal - discountTotal + vatTotal) * 100) / 100;
      const amountPaid = data.amountPaid !== undefined ? Number(data.amountPaid) : (inv.amountPaid || 0);
      const balanceDue = Math.max(0, Math.round((grandTotal - amountPaid) * 100) / 100);

      let status = data.status || inv.status || 'Draft';
      if (amountPaid >= grandTotal && grandTotal > 0) status = 'Paid';
      else if (amountPaid > 0 && amountPaid < grandTotal) status = 'Partial';

      // Re-resolve Customer and Merchant Linkage
      const targetCustId = data.customerId || inv.customerId;
      const targetCustName = data.customerName || data.name || inv.customerName;
      const targetTradingName = data.customerTradingName || data.company || inv.customerTradingName;
      const targetMerchantId = data.merchantId || inv.merchantId;

      const custObj = customers.find((c) =>
        (targetCustId && targetCustId !== 'cust_temp' && c.id === targetCustId) ||
        (targetCustName && (
          c.registeredName.toLowerCase() === targetCustName.toLowerCase() ||
          c.tradingName.toLowerCase() === targetCustName.toLowerCase()
        )) ||
        (targetTradingName && (
          c.registeredName.toLowerCase() === targetTradingName.toLowerCase() ||
          c.tradingName.toLowerCase() === targetTradingName.toLowerCase()
        ))
      );

      const linkedMerchant = users.find((u) =>
        u.role === 'merchant' && (
          (targetMerchantId && u.id === targetMerchantId) ||
          (custObj && (u.customerId === custObj.id || u.id === custObj.id)) ||
          (targetCustId && targetCustId !== 'cust_temp' && (u.customerId === targetCustId || u.id === targetCustId)) ||
          (targetCustName && (
            (u.merchantStoreName && u.merchantStoreName.toLowerCase() === targetCustName.toLowerCase()) ||
            (u.customerName && u.customerName.toLowerCase() === targetCustName.toLowerCase()) ||
            (u.name && u.name.toLowerCase() === targetCustName.toLowerCase())
          )) ||
          (targetTradingName && (
            (u.merchantStoreName && u.merchantStoreName.toLowerCase() === targetTradingName.toLowerCase()) ||
            (u.customerName && u.customerName.toLowerCase() === targetTradingName.toLowerCase())
          ))
        )
      );

      const resolvedCustId = custObj?.id || (targetCustId && targetCustId !== 'cust_temp' ? targetCustId : null) || linkedMerchant?.customerId || linkedMerchant?.id || inv.customerId;
      const resolvedCustName = targetCustName || custObj?.registeredName || linkedMerchant?.merchantStoreName || linkedMerchant?.name || inv.customerName;
      const resolvedTradingName = targetTradingName || custObj?.tradingName || linkedMerchant?.merchantStoreName || inv.customerTradingName;
      const resolvedMerchantId = data.merchantId || linkedMerchant?.id || inv.merchantId;
      const resolvedMerchantName = data.merchantName || linkedMerchant?.merchantStoreName || linkedMerchant?.name || inv.merchantName;
      const resolvedMerchantEmail = data.merchantEmail || linkedMerchant?.email || inv.merchantEmail;
      const branchName = data.branchName || data.branch || custObj?.branches?.[0]?.branchName || linkedMerchant?.branch || inv.branchName || 'Main Branch';
      const branchId = data.branchId || custObj?.branches?.[0]?.id || inv.branchId || branchName;

      const updatedInv: Invoice = {
        ...inv,
        ...data,
        customerId: resolvedCustId,
        customerName: resolvedCustName,
        customerTradingName: resolvedTradingName,
        merchantId: resolvedMerchantId,
        merchantName: resolvedMerchantName,
        merchantEmail: resolvedMerchantEmail,
        branchId,
        branchName,
        branch: branchName,
        items,
        subtotal: Math.round(subtotal * 100) / 100,
        discount: discountPercent,
        discountTotal: Math.round(discountTotal * 100) / 100,
        vatRate: effectiveVatRate,
        vatTotal: Math.round(vatTotal * 100) / 100,
        grandTotal: Math.round(grandTotal * 100) / 100,
        amountPaid: Math.round(amountPaid * 100) / 100,
        balanceDue: Math.round(balanceDue * 100) / 100,
        status,
        updatedAt: new Date().toISOString(),
      };

      resInv = updatedInv;
      return updatedInv;
    });

    // Update any linked Delivery Note
    if (resInv) {
      const currentRes = resInv as Invoice;
      if (currentRes.linkedDeliveryNoteId) {
        nextDeliveryNotes = deliveryNotes.map((dn) => {
          if (dn.id === currentRes.linkedDeliveryNoteId || dn.invoiceId === id) {
            return {
              ...dn,
              customerName: currentRes.customerName,
              branchName: currentRes.branchName || dn.branchName,
              deliveryAddress: currentRes.deliveryAddress || dn.deliveryAddress,
              merchantId: currentRes.merchantId || dn.merchantId,
              merchantName: currentRes.merchantName || dn.merchantName,
              merchantEmail: currentRes.merchantEmail || dn.merchantEmail,
              items: (currentRes.items || []).map((it: any) => ({
                id: it.id || 'dn_it_' + Math.random().toString(36).substring(2, 6),
                sku: it.sku || '',
                description: it.description || it.name || 'Artisanal item',
                packSize: it.packSize || 'Standard',
                quantityOrdered: Number(it.quantity) || 0,
                quantityDelivered: Number(it.quantity) || 0,
              })),
            };
          }
          return dn;
        });
        setDeliveryNotes(nextDeliveryNotes);
      }
    }

    setInvoices(nextInvoices);
    persistToLocal({ invoices: nextInvoices, deliveryNotes: nextDeliveryNotes });
    await syncToCloud({ invoices: nextInvoices, deliveryNotes: nextDeliveryNotes });

    try {
      safeFetchJson(`/api/invoices/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resInv || data),
      }).catch(() => {});
    } catch {}

    return resInv || (data as Invoice);
  };

  const cloneInvoice = async (id: string): Promise<Invoice> => {
    const original = invoices.find((i) => i.id === id);
    const cloned: Invoice = original
      ? {
          ...original,
          id: 'inv_' + Date.now(),
          invoiceNumber: `INV-${new Date().getFullYear()}-${String(invoices.length + 1).padStart(4, '0')}`,
          issueDate: new Date().toISOString().split('T')[0],
          dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
          amountPaid: 0,
          balanceDue: original.grandTotal,
          status: 'Draft',
          createdAt: new Date().toISOString(),
        }
      : {
          id: 'inv_' + Date.now(),
          invoiceNumber: `INV-${new Date().getFullYear()}-0001`,
          customerId: '',
          customerName: '',
          customerTradingName: '',
          deliveryAddress: '',
          customerVat: '',
          notes: '',
          issueDate: new Date().toISOString().split('T')[0],
          dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
          items: [],
          subtotal: 0,
          vatTotal: 0,
          discountTotal: 0,
          grandTotal: 0,
          amountPaid: 0,
          balanceDue: 0,
          status: 'Draft',
          createdAt: new Date().toISOString(),
          createdBy: currentUser?.name || 'Administrator',
        };

    const nextInvoices = [cloned, ...invoices];
    setInvoices(nextInvoices);
    persistToLocal({ invoices: nextInvoices });
    await syncToCloud({ invoices: nextInvoices });

    return cloned;
  };

  const generateDeliveryNoteFromInvoice = async (invoiceId: string, details?: any): Promise<DeliveryNote> => {
    const inv = invoices.find((i) => i.id === invoiceId);
    const newDn: DeliveryNote = {
      id: 'dn_' + Date.now(),
      deliveryNoteNumber: `DN-${new Date().getFullYear()}-${String(deliveryNotes.length + 1).padStart(4, '0')}`,
      invoiceId,
      invoiceNumber: inv?.invoiceNumber || '',
      customerId: inv?.customerId || '',
      customerName: inv?.customerName || '',
      branchId: inv?.branchId,
      branchName: inv?.branchName || '',
      deliveryAddress: inv?.deliveryAddress || '',
      recipientName: details?.recipientName || '',
      recipientPhone: details?.recipientPhone || '',
      driverName: details?.driverName || 'Dispatch Logistics',
      vehicleReg: details?.vehicleReg || '',
      dispatchDate: new Date().toISOString(),
      specialInstructions: details?.specialInstructions || 'Handle with care. Return empty crates upon delivery.',
      items: inv?.items?.map((it) => ({
        id: 'dn_it_' + Math.random().toString(36).substring(2, 7),
        sku: it.sku,
        description: it.description,
        packSize: it.packSize,
        quantityOrdered: it.quantity,
        quantityDelivered: it.quantity,
      })) || [],
      status: 'Draft',
      notes: `Linked to Tax Invoice ${inv?.invoiceNumber || ''}`,
      createdAt: new Date().toISOString(),
    };

    const nextDeliveryNotes = [newDn, ...deliveryNotes];
    setDeliveryNotes(nextDeliveryNotes);
    persistToLocal({ deliveryNotes: nextDeliveryNotes });
    await syncToCloud({ deliveryNotes: nextDeliveryNotes });

    return newDn;
  };

  const deleteInvoice = async (id: string) => {
    const nextInvoices = invoices.filter((i) => i.id !== id);
    setInvoices(nextInvoices);
    persistToLocal({ invoices: nextInvoices });
    await syncToCloud({ invoices: nextInvoices });
  };

  // Delivery Notes
  const createDeliveryNote = async (data: any): Promise<DeliveryNote> => {
    const targetCustId = data.customerId;
    const targetCustName = data.customerName;
    const targetMerchantId = data.merchantId;

    const linkedMerchant = users.find((u) =>
      u.role === 'merchant' &&
      ((targetMerchantId && u.id === targetMerchantId) ||
       (targetCustId && (u.customerId === targetCustId || u.id === targetCustId)) ||
       (targetCustName && u.customerName && u.customerName.toLowerCase() === targetCustName.toLowerCase()) ||
       (targetCustName && u.merchantStoreName && u.merchantStoreName.toLowerCase() === targetCustName.toLowerCase()))
    );

    const newDn: DeliveryNote = {
      id: 'dn_' + Date.now(),
      deliveryNoteNumber: data.deliveryNoteNumber || `DN-${new Date().getFullYear()}-${String(deliveryNotes.length + 1).padStart(4, '0')}`,
      invoiceId: data.invoiceId || '',
      invoiceNumber: data.invoiceNumber || '',
      customerId: data.customerId || linkedMerchant?.customerId || linkedMerchant?.id || 'cust_direct',
      customerName: data.customerName || linkedMerchant?.merchantStoreName || linkedMerchant?.name || 'Direct Client',
      branchId: data.branchId || linkedMerchant?.branch || 'Main Branch',
      branchName: data.branchName || linkedMerchant?.branch || 'Main Branch',
      merchantId: data.merchantId || linkedMerchant?.id,
      merchantName: data.merchantName || linkedMerchant?.merchantStoreName || linkedMerchant?.name,
      deliveryAddress: data.deliveryAddress || '',
      recipientName: data.recipientName || '',
      recipientPhone: data.recipientPhone || '',
      driverName: data.driverName || 'Dispatch Driver',
      vehicleReg: data.vehicleReg || '',
      dispatchDate: data.dispatchDate || new Date().toISOString(),
      deliveryDate: data.deliveryDate,
      specialInstructions: data.specialInstructions || '',
      items: data.items || [],
      status: data.status || 'Draft',
      notes: data.notes || '',
      createdAt: new Date().toISOString(),
    };

    const nextDeliveryNotes = [newDn, ...deliveryNotes];
    setDeliveryNotes(nextDeliveryNotes);
    persistToLocal({ deliveryNotes: nextDeliveryNotes });
    await syncToCloud({ deliveryNotes: nextDeliveryNotes });

    return newDn;
  };

  const updateDeliveryNote = async (id: string, data: any): Promise<DeliveryNote> => {
    let resDn: DeliveryNote | null = null;
    const nextDeliveryNotes = deliveryNotes.map((d) => {
      if (d.id === id) {
        const mod = { ...d, ...data };
        resDn = mod;
        return mod;
      }
      return d;
    });

    setDeliveryNotes(nextDeliveryNotes);
    persistToLocal({ deliveryNotes: nextDeliveryNotes });
    await syncToCloud({ deliveryNotes: nextDeliveryNotes });

    return resDn || (data as DeliveryNote);
  };

  const savePOD = async (id: string, podData: { podSignature: string; podReceivedBy: string; notes?: string }): Promise<DeliveryNote> => {
    let resDn: DeliveryNote | null = null;
    const nextDeliveryNotes = deliveryNotes.map((d) => {
      if (d.id === id) {
        const mod: DeliveryNote = {
          ...d,
          podSignature: podData.podSignature,
          podReceivedBy: podData.podReceivedBy,
          podReceivedAt: new Date().toISOString(),
          deliveryDate: new Date().toISOString(),
          status: 'Delivered',
          notes: podData.notes ? `${d.notes ? d.notes + ' ' : ''}${podData.notes}` : d.notes,
        };
        resDn = mod;
        return mod;
      }
      return d;
    });

    setDeliveryNotes(nextDeliveryNotes);
    persistToLocal({ deliveryNotes: nextDeliveryNotes });
    await syncToCloud({ deliveryNotes: nextDeliveryNotes });

    return resDn || (podData as any);
  };

  const deleteDeliveryNote = async (id: string) => {
    const nextDeliveryNotes = deliveryNotes.filter((d) => d.id !== id);
    setDeliveryNotes(nextDeliveryNotes);
    persistToLocal({ deliveryNotes: nextDeliveryNotes });
    await syncToCloud({ deliveryNotes: nextDeliveryNotes });
  };

  // Quotations
  const createQuotation = async (data: any): Promise<Quotation> => {
    const items = data.items || [];
    const subtotal = items.reduce((acc: number, item: any) => acc + (Number(item.subtotal) || 0), 0);
    const vatTotal = items.reduce((acc: number, item: any) => acc + (Number(item.vatAmount) || 0), 0);
    const discountTotal = items.reduce((acc: number, item: any) => {
      const raw = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
      const disc = raw * ((Number(item.discountPercent) || 0) / 100);
      return acc + disc;
    }, 0);
    const grandTotal = subtotal + vatTotal;

    const newQuote: Quotation = {
      id: 'qte_' + Date.now(),
      quoteNumber: data.quoteNumber || `QTE-${new Date().getFullYear()}-${String(quotations.length + 1).padStart(4, '0')}`,
      customerId: data.customerId,
      customerName: data.customerName,
      customerTradingName: data.customerTradingName || data.customerName,
      branchId: data.branchId,
      branchName: data.branchName,
      issueDate: data.issueDate || new Date().toISOString().split('T')[0],
      expiryDate: data.expiryDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      items,
      subtotal: Math.round(subtotal * 100) / 100,
      vatTotal: Math.round(vatTotal * 100) / 100,
      discountTotal: Math.round(discountTotal * 100) / 100,
      grandTotal: Math.round(grandTotal * 100) / 100,
      status: data.status || 'Draft',
      terms: data.terms || 'Strictly 30 days quote validity.',
      createdAt: new Date().toISOString(),
    };

    const nextQuotes = [newQuote, ...quotations];
    setQuotations(nextQuotes);
    persistToLocal({ quotations: nextQuotes });
    await syncToCloud({ quotations: nextQuotes });

    return newQuote;
  };

  const updateQuotation = async (id: string, data: any): Promise<Quotation> => {
    let resQ: Quotation | null = null;
    const nextQuotes = quotations.map((q) => {
      if (q.id === id) {
        const mod = { ...q, ...data };
        resQ = mod;
        return mod;
      }
      return q;
    });

    setQuotations(nextQuotes);
    persistToLocal({ quotations: nextQuotes });
    await syncToCloud({ quotations: nextQuotes });

    return resQ || (data as Quotation);
  };

  const convertQuotation = async (id: string): Promise<{ quotation: Quotation; invoice: Invoice; deliveryNote: DeliveryNote }> => {
    const quote = quotations.find((q) => q.id === id);
    const invoiceNumber = `INV-${new Date().getFullYear()}-${String(invoices.length + 1).padStart(4, '0')}`;
    const dnNumber = `DN-${new Date().getFullYear()}-${String(deliveryNotes.length + 1).padStart(4, '0')}`;

    const quoteIssueDate = new Date().toISOString().split('T')[0];
    const quoteCust = customers.find((c) => c.id === quote?.customerId);
    const quoteMerchant = users.find(
      (u) =>
        u.role === 'merchant' &&
        ((quote?.customerId && (u.customerId === quote.customerId || u.id === quote.customerId)) ||
          (quote?.customerName && u.merchantStoreName?.toLowerCase() === quote.customerName.toLowerCase()))
    );
    const quoteTermsDays = resolveAccountPaymentTermsDays(quoteMerchant, quoteCust);

    const newInvoice: Invoice = {
      id: 'inv_' + Date.now(),
      invoiceNumber,
      customerId: quote?.customerId || '',
      customerName: quote?.customerName || '',
      customerTradingName: quote?.customerTradingName || quote?.customerName || '',
      branchId: quote?.branchId,
      branchName: quote?.branchName,
      deliveryAddress: 'Standard Delivery Site',
      customerVat: '',
      issueDate: quoteIssueDate,
      dueDate: computeDueDateFromTerms(quoteIssueDate, quoteTermsDays),
      items: quote?.items || [],
      subtotal: quote?.subtotal || 0,
      vatTotal: quote?.vatTotal || 0,
      discountTotal: quote?.discountTotal || 0,
      grandTotal: quote?.grandTotal || 0,
      amountPaid: 0,
      balanceDue: quote?.grandTotal || 0,
      status: 'Sent',
      notes: `Converted from Quotation ${quote?.quoteNumber || ''}`,
      linkedQuotationId: quote?.id,
      createdAt: new Date().toISOString(),
      createdBy: 'Quotation Conversion',
    };

    const newDn: DeliveryNote = {
      id: 'dn_' + (Date.now() + 1),
      deliveryNoteNumber: dnNumber,
      invoiceId: newInvoice.id,
      invoiceNumber: newInvoice.invoiceNumber,
      customerId: quote?.customerId || '',
      customerName: quote?.customerName || '',
      branchId: quote?.branchId,
      branchName: quote?.branchName || '',
      deliveryAddress: newInvoice.deliveryAddress,
      recipientName: 'Receiving Officer',
      recipientPhone: '',
      driverName: 'Dispatch Logistics',
      vehicleReg: '',
      dispatchDate: new Date().toISOString(),
      specialInstructions: 'Converted from accepted quotation. Count all crates upon arrival.',
      items: quote?.items?.map((it) => ({
        id: 'dn_it_' + Math.random().toString(36).substring(2, 7),
        sku: it.sku,
        description: it.description,
        packSize: it.packSize,
        quantityOrdered: it.quantity,
        quantityDelivered: it.quantity,
      })) || [],
      status: 'Draft',
      notes: `Linked to Tax Invoice ${newInvoice.invoiceNumber}`,
      createdAt: new Date().toISOString(),
    };

    newInvoice.linkedDeliveryNoteId = newDn.id;

    let updatedQuote = quote;
    if (quote) {
      updatedQuote = { ...quote, status: 'Converted', convertedInvoiceId: newInvoice.id, convertedDeliveryNoteId: newDn.id };
    }

    const nextQuotes = quotations.map((q) => (q.id === id ? updatedQuote! : q));
    const nextInvoices = [newInvoice, ...invoices];
    const nextDeliveryNotes = [newDn, ...deliveryNotes];

    setQuotations(nextQuotes);
    setInvoices(nextInvoices);
    setDeliveryNotes(nextDeliveryNotes);

    persistToLocal({ quotations: nextQuotes, invoices: nextInvoices, deliveryNotes: nextDeliveryNotes });
    await syncToCloud({ quotations: nextQuotes, invoices: nextInvoices, deliveryNotes: nextDeliveryNotes });

    return { quotation: updatedQuote!, invoice: newInvoice, deliveryNote: newDn };
  };

  const deleteQuotation = async (id: string) => {
    const nextQuotes = quotations.filter((q) => q.id !== id);
    setQuotations(nextQuotes);
    persistToLocal({ quotations: nextQuotes });
    await syncToCloud({ quotations: nextQuotes });
  };

  // Payments
  const recordPayment = async (data: any): Promise<Payment> => {
    const amount = Number(data.amount) || 0;
    const inv = invoices.find((i) => i.id === data.invoiceId);

    const newPay: Payment = {
      id: 'pay_' + Date.now(),
      paymentNumber: data.paymentNumber || `PAY-${new Date().getFullYear()}-${String(payments.length + 1).padStart(4, '0')}`,
      invoiceId: data.invoiceId || '',
      invoiceNumber: data.invoiceNumber || inv?.invoiceNumber || '',
      customerId: data.customerId || inv?.customerId || '',
      customerName: data.customerName || inv?.customerName || '',
      paymentDate: data.paymentDate || new Date().toISOString().split('T')[0],
      amount: Math.round(amount * 100) / 100,
      paymentMethod: data.paymentMethod || 'Bank Transfer / EFT',
      referenceNumber: data.referenceNumber || '',
      notes: data.notes || '',
      recordedBy: currentUser?.name || 'Accounts Officer',
      createdAt: new Date().toISOString(),
    };

    let nextInvoices = invoices;
    if (inv) {
      const newPaid = Math.round((inv.amountPaid + amount) * 100) / 100;
      const creditApplied = Number(inv.creditApplied) || 0;
      const newBal = Math.max(0, Math.round((inv.grandTotal - newPaid - creditApplied) * 100) / 100);
      let newStat = inv.status;
      if (newBal <= 0.01) newStat = 'Paid';
      else if (newPaid + creditApplied > 0) newStat = 'Partial';

      nextInvoices = invoices.map((i) => (i.id === inv.id ? { ...i, amountPaid: newPaid, balanceDue: newBal, status: newStat } : i));
      invoicesRef.current = nextInvoices;
      setInvoices(nextInvoices);
    }

    const nextPayments = [newPay, ...payments];
    setPayments(nextPayments);
    persistToLocal({ payments: nextPayments, invoices: nextInvoices });
    await syncToCloud({ payments: nextPayments, invoices: nextInvoices });

    const paymentNoteLower = `${newPay.notes || ''} ${newPay.referenceNumber || ''} ${data.status || ''}`.toLowerCase();
    const isFailedPayment =
      newPay.amount <= 0 ||
      paymentNoteLower.includes('fail') ||
      paymentNoteLower.includes('bounc') ||
      paymentNoteLower.includes('revers') ||
      paymentNoteLower.includes('declin');

    // Admin push notification (payment received or failed payment)
    void dispatchAppPushEvent({
      audience: 'admin',
      eventType: isFailedPayment ? 'payment_failed' : 'payment_received',
      title: isFailedPayment
        ? `Payment Issue: ${newPay.customerName || newPay.invoiceNumber || newPay.paymentNumber}`
        : `Payment Received: ${company.currency || 'R'}${newPay.amount.toFixed(2)}`,
      body: isFailedPayment
        ? `Flagged payment (${newPay.paymentNumber}) for ${newPay.customerName || 'Client'}. Tap to review.`
        : `${newPay.customerName || 'Client'} paid via ${newPay.paymentMethod}${newPay.invoiceNumber ? ` (${newPay.invoiceNumber})` : ''}.`,
      url: '/?view=admin&module=payments',
      tag: `pay-${newPay.id}`,
    });

    // Personalised Client push notification to the specific customer/merchant account
    if (!isFailedPayment) {
      const targetIds: string[] = [];
      const targetEmails: string[] = [];
      const invDirectMerchant = inv?.merchantId
        ? usersRef.current.find((u) => u.id === inv.merchantId)
        : undefined;
      if (inv?.merchantId && invDirectMerchant?.merchantAccessLevel !== 'staff') {
        targetIds.push(inv.merchantId);
      }
      if (inv?.merchantEmail && invDirectMerchant?.merchantAccessLevel !== 'staff') {
        targetEmails.push(inv.merchantEmail);
      }
      usersRef.current.forEach((u) => {
        if (u.role !== 'merchant' || u.merchantAccessLevel === 'staff') return;
        const matchById =
          (newPay.customerId && (u.customerId === newPay.customerId || u.id === newPay.customerId)) ||
          (inv?.customerId && (u.customerId === inv.customerId || u.id === inv.customerId));
        const matchByName =
          newPay.customerName &&
          ((u.merchantStoreName && u.merchantStoreName.toLowerCase() === newPay.customerName.toLowerCase()) ||
            (u.customerName && u.customerName.toLowerCase() === newPay.customerName.toLowerCase()));
        if (matchById || matchByName) {
          if (!targetIds.includes(u.id)) targetIds.push(u.id);
          if (u.email && !targetEmails.includes(u.email)) targetEmails.push(u.email);
        }
      });
      if (targetIds.length > 0 || targetEmails.length > 0) {
        void dispatchAppPushEvent({
          audience: 'client',
          eventType: 'payments',
          title: `Payment Confirmed: ${company.currency || 'R'}${newPay.amount.toFixed(2)}`,
          body: `Thank you! Your ${newPay.paymentMethod} payment${newPay.invoiceNumber ? ` for ${newPay.invoiceNumber}` : ''} has been recorded.`,
          url: '/?view=merchant&tab=invoices',
          tag: `client-pay-${newPay.id}`,
          targetUserIds: targetIds,
          targetEmails,
        });
      }
    }

    return newPay;
  };

  const deletePayment = async (id: string) => {
    const nextPayments = payments.filter((p) => p.id !== id);
    setPayments(nextPayments);
    persistToLocal({ payments: nextPayments });
    await syncToCloud({ payments: nextPayments });
  };

  // Merchant Payment & Proof of Payment (POP) Submissions
  // IMPORTANT: Never deducts from invoice balance until an Admin explicitly accepts it.
  const submitMerchantPayment: ERPContextType['submitMerchantPayment'] = async (data) => {
    const cleanAmount = Math.round((Number(data.amount) || 0) * 100) / 100;
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      throw new Error('Please enter a valid payment amount greater than R0.00.');
    }
    if (!data.referenceNumber || !data.referenceNumber.trim()) {
      throw new Error('Please enter your bank transfer / payment reference number.');
    }

    const nowIso = new Date().toISOString();
    const id = `mpop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const existingList = merchantPaymentSubmissionsRef.current || merchantPaymentSubmissions || [];
    const submissionNumber = `POP-${new Date().getFullYear()}-${String(existingList.length + 1).padStart(4, '0')}`;

    const linkedInvoice = data.invoiceId
      ? invoicesRef.current.find((i) => i.id === data.invoiceId)
      : undefined;

    if (data.proof?.dataUrl) {
      await savePaymentProof({
        submissionId: id,
        fileName: data.proof.fileName,
        mimeType: data.proof.mimeType,
        sizeBytes: data.proof.sizeBytes,
        dataUrl: data.proof.dataUrl,
        uploadedAt: nowIso,
      });
    }

    const submission: MerchantPaymentSubmission = {
      id,
      submissionNumber,
      merchantId: data.merchantId || currentUser?.id || '',
      merchantName: data.merchantName || currentUser?.name || 'Merchant Accounts',
      merchantStoreName:
        data.merchantStoreName ||
        currentUser?.merchantStoreName ||
        currentUser?.customerName ||
        data.customerName ||
        'Merchant Account',
      merchantEmail: data.merchantEmail || currentUser?.email || '',
      customerId: data.customerId || linkedInvoice?.customerId || currentUser?.customerId || '',
      customerName:
        data.customerName ||
        linkedInvoice?.customerName ||
        currentUser?.merchantStoreName ||
        currentUser?.name ||
        'Merchant Partner',
      branch: data.branch || currentUser?.branch || '',
      invoiceId: data.invoiceId || linkedInvoice?.id || '',
      invoiceNumber: data.invoiceNumber || linkedInvoice?.invoiceNumber || '',
      invoiceTotalSnapshot:
        data.invoiceTotalSnapshot ?? (linkedInvoice ? Number(linkedInvoice.grandTotal) || 0 : undefined),
      invoiceBalanceSnapshot:
        data.invoiceBalanceSnapshot ?? (linkedInvoice ? Number(linkedInvoice.balanceDue) || 0 : undefined),
      paymentType: data.paymentType || 'PARTIAL',
      amount: cleanAmount,
      paymentDate: data.paymentDate || nowIso.split('T')[0],
      paymentMethod: data.paymentMethod || 'Bank Transfer / EFT',
      referenceNumber: data.referenceNumber.trim().slice(0, 80),
      notes: (data.notes || '').trim().slice(0, 500),
      hasProof: Boolean(data.proof?.dataUrl),
      proofFileName: data.proof?.fileName,
      proofMimeType: data.proof?.mimeType,
      proofSizeBytes: data.proof?.sizeBytes,
      status: 'PENDING',
      submittedBy: currentUser?.name || data.merchantName || 'Merchant Accounts',
      submittedAt: nowIso,
    };

    const nextSubmissions = [submission, ...existingList];
    merchantPaymentSubmissionsRef.current = nextSubmissions;
    setMerchantPaymentSubmissions(nextSubmissions);
    persistToLocal({ merchantPaymentSubmissions: nextSubmissions });
    await syncToCloud({ merchantPaymentSubmissions: nextSubmissions });

    // Notify Admin ERP instantly to inspect POP & approve/deduct
    void dispatchAppPushEvent({
      audience: 'admin',
      eventType: 'payment_received',
      title: `POP Submitted: ${company.currency || 'R'}${cleanAmount.toFixed(2)} (${submission.paymentType === 'PARTIAL' ? 'Partial' : submission.paymentType === 'FULL' ? 'Full' : 'On Account'})`,
      body: `${submission.merchantStoreName} submitted ${submission.submissionNumber}${submission.invoiceNumber ? ` for ${submission.invoiceNumber}` : ''}. Tap to inspect POP & approve.`,
      url: '/?view=admin&module=payment-approvals',
      tag: `mpop-${submission.id}`,
    });

    return submission;
  };

  const approveMerchantPaymentSubmission: ERPContextType['approveMerchantPaymentSubmission'] = async (
    submissionId,
    options
  ) => {
    if (!currentUser || currentUser.role === 'merchant') {
      throw new Error('Only authorized Admin ERP accounts can accept merchant payments.');
    }

    const existingList = merchantPaymentSubmissionsRef.current || merchantPaymentSubmissions || [];
    const target = existingList.find((s) => s.id === submissionId);
    if (!target) {
      throw new Error('Payment submission record could not be found.');
    }
    if (target.status !== 'PENDING') {
      throw new Error(`This submission has already been ${target.status.toLowerCase()}.`);
    }

    const approvedAmount = Math.round(
      (Number(options?.approvedAmount ?? target.amount) || 0) * 100
    ) / 100;
    if (!Number.isFinite(approvedAmount) || approvedAmount <= 0) {
      throw new Error('Approved payment amount must be greater than R0.00.');
    }

    const nowIso = new Date().toISOString();
    const inv = target.invoiceId
      ? invoicesRef.current.find((i) => i.id === target.invoiceId)
      : target.invoiceNumber
        ? invoicesRef.current.find((i) => i.invoiceNumber === target.invoiceNumber)
        : undefined;

    const newPay: Payment = {
      id: 'pay_' + Date.now(),
      paymentNumber: `PAY-${new Date().getFullYear()}-${String(payments.length + 1).padStart(4, '0')}`,
      invoiceId: inv?.id || target.invoiceId || '',
      invoiceNumber: inv?.invoiceNumber || target.invoiceNumber || '',
      customerId: inv?.customerId || target.customerId || '',
      customerName: inv?.customerName || target.customerName || target.merchantStoreName,
      paymentDate: target.paymentDate || nowIso.split('T')[0],
      amount: approvedAmount,
      paymentMethod: target.paymentMethod || 'Bank Transfer / EFT',
      referenceNumber: target.referenceNumber || target.submissionNumber,
      notes: [
        `Approved Merchant POP ${target.submissionNumber} (${target.paymentType})`,
        target.notes ? `Merchant note: ${target.notes}` : '',
        options?.reviewNotes ? `Admin note: ${options.reviewNotes.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      recordedBy: currentUser.name || 'Admin Accounts',
      createdAt: nowIso,
    };

    // Deduct from invoice balance ONLY NOW upon Admin acceptance
    let nextInvoices = invoicesRef.current;
    if (inv) {
      const newPaid = Math.round(((Number(inv.amountPaid) || 0) + approvedAmount) * 100) / 100;
      const creditApplied = Number(inv.creditApplied) || 0;
      const newBal = Math.max(0, Math.round((inv.grandTotal - newPaid - creditApplied) * 100) / 100);
      let newStat = inv.status;
      if (newBal <= 0.01) newStat = 'Paid';
      else if (newPaid + creditApplied > 0) newStat = 'Partial';

      nextInvoices = invoicesRef.current.map((i) =>
        i.id === inv.id ? { ...i, amountPaid: newPaid, balanceDue: newBal, status: newStat } : i
      );
      invoicesRef.current = nextInvoices;
      setInvoices(nextInvoices);
    }

    const updatedSubmission: MerchantPaymentSubmission = {
      ...target,
      status: 'APPROVED',
      approvedAmount,
      reviewedBy: currentUser.name || 'Admin Accounts',
      reviewedAt: nowIso,
      reviewNotes: (options?.reviewNotes || '').trim().slice(0, 400),
      linkedPaymentId: newPay.id,
      linkedPaymentNumber: newPay.paymentNumber,
    };

    const nextSubmissions = existingList.map((s) => (s.id === submissionId ? updatedSubmission : s));
    const nextPayments = [newPay, ...payments];

    merchantPaymentSubmissionsRef.current = nextSubmissions;
    setMerchantPaymentSubmissions(nextSubmissions);
    setPayments(nextPayments);

    persistToLocal({
      merchantPaymentSubmissions: nextSubmissions,
      payments: nextPayments,
      invoices: nextInvoices,
    });
    await syncToCloud({
      merchantPaymentSubmissions: nextSubmissions,
      payments: nextPayments,
      invoices: nextInvoices,
    });

    // Notify the Merchant Accounts Team that their POP was approved & invoice credited
    const targetIds: string[] = [];
    const targetEmails: string[] = [];
    if (target.merchantId) targetIds.push(target.merchantId);
    if (target.merchantEmail) targetEmails.push(target.merchantEmail);
    usersRef.current.forEach((u) => {
      if (u.role !== 'merchant' || u.merchantAccessLevel === 'staff') return;
      const sameCustomer =
        (target.customerId && (u.customerId === target.customerId || u.id === target.customerId)) ||
        (target.merchantStoreName &&
          u.merchantStoreName &&
          u.merchantStoreName.toLowerCase() === target.merchantStoreName.toLowerCase());
      if (sameCustomer) {
        if (!targetIds.includes(u.id)) targetIds.push(u.id);
        if (u.email && !targetEmails.includes(u.email)) targetEmails.push(u.email);
      }
    });

    if (targetIds.length > 0 || targetEmails.length > 0) {
      void dispatchAppPushEvent({
        audience: 'client',
        eventType: 'payments',
        title: `Payment Approved: ${company.currency || 'R'}${approvedAmount.toFixed(2)}`,
        body: `Your submission ${target.submissionNumber}${target.invoiceNumber ? ` for ${target.invoiceNumber}` : ''} has been verified and credited (${newPay.paymentNumber}).`,
        url: '/?view=merchant&tab=payments',
        tag: `mpop-ok-${target.id}`,
        targetUserIds: targetIds,
        targetEmails,
      });
    }

    return { submission: updatedSubmission, payment: newPay };
  };

  const rejectMerchantPaymentSubmission: ERPContextType['rejectMerchantPaymentSubmission'] = async (
    submissionId,
    reviewNotes
  ) => {
    if (!currentUser || currentUser.role === 'merchant') {
      throw new Error('Only authorized Admin ERP accounts can review merchant payments.');
    }

    const existingList = merchantPaymentSubmissionsRef.current || merchantPaymentSubmissions || [];
    const target = existingList.find((s) => s.id === submissionId);
    if (!target) {
      throw new Error('Payment submission record could not be found.');
    }
    if (target.status !== 'PENDING') {
      throw new Error(`This submission has already been ${target.status.toLowerCase()}.`);
    }

    const cleanReason = (reviewNotes || '').trim().slice(0, 400);
    if (!cleanReason) {
      throw new Error('Please provide a brief reason so the merchant knows what to fix or re-upload.');
    }

    const nowIso = new Date().toISOString();
    const updatedSubmission: MerchantPaymentSubmission = {
      ...target,
      status: 'REJECTED',
      reviewedBy: currentUser.name || 'Admin Accounts',
      reviewedAt: nowIso,
      reviewNotes: cleanReason,
    };

    const nextSubmissions = existingList.map((s) => (s.id === submissionId ? updatedSubmission : s));
    merchantPaymentSubmissionsRef.current = nextSubmissions;
    setMerchantPaymentSubmissions(nextSubmissions);
    persistToLocal({ merchantPaymentSubmissions: nextSubmissions });
    await syncToCloud({ merchantPaymentSubmissions: nextSubmissions });

    const targetIds: string[] = target.merchantId ? [target.merchantId] : [];
    const targetEmails: string[] = target.merchantEmail ? [target.merchantEmail] : [];
    if (targetIds.length > 0 || targetEmails.length > 0) {
      void dispatchAppPushEvent({
        audience: 'client',
        eventType: 'payments',
        title: `Payment POP Needs Attention (${target.submissionNumber})`,
        body: `${cleanReason}. Please re-submit your proof of payment on the Payments tab.`,
        url: '/?view=merchant&tab=payments',
        tag: `mpop-rej-${target.id}`,
        targetUserIds: targetIds,
        targetEmails,
      });
    }

    return updatedSubmission;
  };

  // Refunds & Credit Notes (Linked across Tax Invoices, Merchant Orders, POS, Stock & General Ledger)
  const createCreditNote = async (data: {
    sourceType?: CreditNoteSourceType;
    issueDate?: string;
    customerId?: string;
    customerName: string;
    customerTradingName?: string;
    customerVat?: string;
    branchId?: string;
    branchName?: string;
    invoiceId?: string;
    invoiceNumber?: string;
    merchantOrderId?: string;
    merchantOrderNumber?: string;
    posTransactionId?: string;
    posReceiptNumber?: string;
    items: Partial<CreditNoteItem>[];
    reason: CreditNoteReason;
    settlementMethod: CreditNoteSettlementMethod;
    refundReference?: string;
    restockItems?: boolean;
    notes?: string;
  }): Promise<CreditNote> => {
    const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
    const isDirectRefund =
      data.settlementMethod === 'Bank Transfer / EFT Refund' ||
      data.settlementMethod === 'Cash Refund' ||
      data.settlementMethod === 'Card Refund';

    const prefix = isDirectRefund ? 'RF' : 'CN';
    const year = new Date().getFullYear();
    const seq = creditNotesRef.current.length + 1;
    const creditNoteNumber = `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
    const issueDate = data.issueDate || new Date().toISOString().split('T')[0];
    const nowIso = new Date().toISOString();

    const normalizedItems: CreditNoteItem[] = (data.items || [])
      .filter((it) => (Number(it.quantity) || 0) > 0)
      .map((it, idx) => {
        const qty = Number(it.quantity) || 0;
        const unitPrice = Number(it.unitPrice) || 0;
        const vatRate = Number(it.vatRate ?? company.vatRate ?? 0);
        const subtotal = round2(qty * unitPrice);
        const vatAmount = round2(subtotal * (vatRate / 100));
        const total = round2(subtotal + vatAmount);
        return {
          id: it.id || `cni_${Date.now()}_${idx}`,
          productId: it.productId,
          sku: it.sku || 'ADJ',
          description: it.description || 'Credit Adjustment',
          packSize: it.packSize || 'Unit',
          quantity: qty,
          unitPrice,
          vatRate,
          subtotal,
          vatAmount,
          total,
        };
      });

    const subtotal = round2(normalizedItems.reduce((acc, it) => acc + it.subtotal, 0));
    const vatTotal = round2(normalizedItems.reduce((acc, it) => acc + it.vatAmount, 0));
    const grandTotal = round2(subtotal + vatTotal);

    const payload: Partial<ERPDatabase> = {};

    // 1. Link to Tax Invoice & update balanceDue / creditApplied / status
    let linkedInvId = data.invoiceId;
    let linkedInvNum = data.invoiceNumber;
    if (!linkedInvId && data.merchantOrderId) {
      const ord = merchantOrders.find((o) => o.id === data.merchantOrderId);
      if (ord?.invoiceId) linkedInvId = ord.invoiceId;
    }
    if (!linkedInvId && data.posTransactionId) {
      const tx = posTransactionsRef.current.find((t) => t.id === data.posTransactionId);
      if (tx?.invoiceId) linkedInvId = tx.invoiceId;
    }

    let invoiceApplied = false;
    let originalInvoiceSnapshot: Invoice | undefined;
    let updatedInvoiceSnapshot: Invoice | undefined;

    if (linkedInvId) {
      const invIdx = invoicesRef.current.findIndex((i) => i.id === linkedInvId);
      if (invIdx >= 0) {
        const inv = invoicesRef.current[invIdx];
        linkedInvNum = linkedInvNum || inv.invoiceNumber;

        // Freeze clean copy of the ORIGINAL invoice before applying this Credit Note
        originalInvoiceSnapshot = {
          ...inv,
          items: (inv.items || []).map((it) => ({ ...it })),
          creditNoteNumbers: inv.creditNoteNumbers ? [...inv.creditNoteNumbers] : [],
        };

        const existingCnNumbers = Array.isArray(inv.creditNoteNumbers) ? inv.creditNoteNumbers : [];
        const nextCnNumbers = existingCnNumbers.includes(creditNoteNumber)
          ? existingCnNumbers
          : [...existingCnNumbers, creditNoteNumber];

        const prevCreditApplied = Number(inv.creditApplied) || 0;
        const nextCreditApplied = round2(prevCreditApplied + grandTotal);
        const nextBalanceDue = Math.max(0, round2(inv.grandTotal - inv.amountPaid - nextCreditApplied));
        let nextStatus = inv.status;
        if (nextBalanceDue <= 0.01) {
          nextStatus = 'Paid';
        } else if (inv.amountPaid + nextCreditApplied > 0) {
          nextStatus = 'Partial';
        }

        const revisedInvoice: Invoice = {
          ...inv,
          items: (inv.items || []).map((it) => ({ ...it })),
          creditApplied:
            data.settlementMethod === 'Apply to Invoice Balance'
              ? nextCreditApplied
              : prevCreditApplied,
          creditNoteNumbers: nextCnNumbers,
          balanceDue:
            data.settlementMethod === 'Apply to Invoice Balance'
              ? nextBalanceDue
              : inv.balanceDue,
          status:
            data.settlementMethod === 'Apply to Invoice Balance'
              ? nextStatus
              : inv.status,
        };

        // Snapshot of the UPDATED invoice after credit/refund adjustment
        updatedInvoiceSnapshot = {
          ...revisedInvoice,
          creditApplied: nextCreditApplied,
          balanceDue: nextBalanceDue,
          status: nextStatus,
          notes: `${inv.notes ? `${inv.notes} | ` : ''}Updated by ${creditNoteNumber} (${data.settlementMethod}: -${company.currency || 'R'} ${grandTotal.toFixed(2)})`,
        };

        const updatedInvoices = invoicesRef.current.map((i) =>
          i.id === inv.id ? revisedInvoice : i
        );
        invoicesRef.current = updatedInvoices;
        setInvoices(updatedInvoices);
        payload.invoices = updatedInvoices;
        if (data.settlementMethod === 'Apply to Invoice Balance') {
          invoiceApplied = true;
        }
      }
    }

    // 2. Link to Inventory & Stock Movements when Restock Returned Goods is enabled
    const stockMovementIds: string[] = [];
    let didRestock = false;
    if (data.restockItems && normalizedItems.length > 0) {
      let nextProducts = [...productsRef.current];
      let nextStatuses = [...stockItemStatusesRef.current];
      let nextMovements = [...stockMovementsRef.current];
      let productsModified = false;
      let statusesModified = false;

      normalizedItems.forEach((it, idx) => {
        if (it.quantity <= 0) return;

        // Match catalog product
        const pIdx = nextProducts.findIndex(
          (p) =>
            (it.productId && p.id === it.productId) ||
            (it.sku && it.sku !== 'ADJ' && p.sku?.toLowerCase() === it.sku.toLowerCase()) ||
            p.name.toLowerCase() === it.description.toLowerCase()
        );
        if (pIdx >= 0) {
          const prod = nextProducts[pIdx];
          nextProducts[pIdx] = {
            ...prod,
            stockOnHand: round2((Number(prod.stockOnHand) || 0) + it.quantity),
          };
          productsModified = true;
        }

        // Match stock status record
        const sIdx = nextStatuses.findIndex(
          (s) =>
            (it.sku && it.sku !== 'ADJ' && s.sku?.toLowerCase() === it.sku.toLowerCase()) ||
            s.name.toLowerCase() === it.description.toLowerCase()
        );
        if (sIdx >= 0) {
          const st = nextStatuses[sIdx];
          nextStatuses[sIdx] = {
            ...st,
            quantityOnHand: round2((Number(st.quantityOnHand) || 0) + it.quantity),
            isFinished: false,
            updatedAt: nowIso,
          };
          statusesModified = true;
        }

        const mvId = `sm_cn_${Date.now()}_${idx}`;
        const mvNum = `SM-${year}-${String(nextMovements.length + 1).padStart(4, '0')}`;
        const newMv: StockMovement = {
          id: mvId,
          movementNumber: mvNum,
          timestamp: nowIso,
          type: 'RETURN',
          productId: pIdx >= 0 ? nextProducts[pIdx].id : it.productId,
          stockItemId: sIdx >= 0 ? nextStatuses[sIdx].id : undefined,
          barcode: (pIdx >= 0 && nextProducts[pIdx].barcode) || it.sku || 'RETURN',
          sku: it.sku,
          productName: it.description,
          category: pIdx >= 0 ? nextProducts[pIdx].category : 'Sales Return',
          quantity: it.quantity,
          unit: it.packSize || 'Unit',
          destinationBranch: data.branchName || 'Main Bakery',
          reason: `Sales Return (${creditNoteNumber})`,
          notes: `Restocked via ${creditNoteNumber} for ${data.customerName} — ${data.reason}`,
          recordedBy: currentUser?.name || 'Admin',
          costValue: round2((pIdx >= 0 ? nextProducts[pIdx].costPrice || it.unitPrice : it.unitPrice) * it.quantity),
        };
        nextMovements = [newMv, ...nextMovements];
        stockMovementIds.push(mvId);
        didRestock = true;
      });

      if (productsModified) {
        productsRef.current = nextProducts;
        setProducts(nextProducts);
        payload.products = nextProducts;
      }
      if (statusesModified) {
        stockItemStatusesRef.current = nextStatuses;
        setStockItemStatuses(nextStatuses);
        payload.stockItemStatuses = nextStatuses;
      }
      if (stockMovementIds.length > 0) {
        stockMovementsRef.current = nextMovements;
        setStockMovements(nextMovements);
        payload.stockMovements = nextMovements;
      }
    }

    // 3. Link to Accounting / General Ledger (Balanced Double-Entry Journal)
    let journalEntryId: string | undefined;
    if (grandTotal > 0) {
      const jeLines = [];
      if (subtotal > 0) {
        jeLines.push({
          id: `jel_cn_rev_${Date.now()}`,
          accountCode: '4010',
          accountName: 'Sales Returns & Allowances (Contra Revenue)',
          debit: subtotal,
          credit: 0,
          description: `${creditNoteNumber} — ${data.customerName}`,
        });
      }
      if (vatTotal > 0) {
        jeLines.push({
          id: `jel_cn_vat_${Date.now() + 1}`,
          accountCode: '2020',
          accountName: 'SARS Output VAT Control',
          debit: vatTotal,
          credit: 0,
          description: `VAT reversal on ${creditNoteNumber}`,
        });
      }

      const creditAccount =
        data.settlementMethod === 'Cash Refund'
          ? { code: '1020', name: 'Petty Cash - Bakery Front & Kitchen' }
          : data.settlementMethod === 'Bank Transfer / EFT Refund' || data.settlementMethod === 'Card Refund'
          ? { code: '1010', name: `Bank Account - ${company.bankName || 'Operating Bank'}` }
          : { code: '1030', name: 'Accounts Receivable (Debtors Control)' };

      jeLines.push({
        id: `jel_cn_cr_${Date.now() + 2}`,
        accountCode: creditAccount.code,
        accountName: creditAccount.name,
        debit: 0,
        credit: grandTotal,
        description: `${data.settlementMethod}${linkedInvNum ? ` (${linkedInvNum})` : ''}`,
      });

      const newJE: JournalEntry = {
        id: `je_cn_${Date.now()}`,
        entryNumber: `JE-${creditNoteNumber}`,
        date: issueDate,
        reference: creditNoteNumber,
        description: `${isDirectRefund ? 'Customer Refund' : 'Credit Note'} ${creditNoteNumber} — ${data.customerName} (${data.reason})`,
        lines: jeLines,
        totalDebit: grandTotal,
        totalCredit: grandTotal,
        postedBy: currentUser?.name || 'Financial Controller',
        createdAt: nowIso,
      };
      journalEntryId = newJE.id;
      const nextJournals = [newJE, ...journalEntriesRef.current];
      journalEntriesRef.current = nextJournals;
      setJournalEntries(nextJournals);
      payload.journalEntries = nextJournals;
    }

    // 4. Link to POS Receipt if sourced from POS
    if (data.posTransactionId) {
      const txIdx = posTransactionsRef.current.findIndex((t) => t.id === data.posTransactionId);
      if (txIdx >= 0 && posTransactionsRef.current[txIdx].status !== 'REFUNDED') {
        const nextTxs = posTransactionsRef.current.map((t) =>
          t.id === data.posTransactionId
            ? {
                ...t,
                status: 'REFUNDED' as const,
                notes: `${t.notes ? t.notes + ' | ' : ''}Refunded via ${creditNoteNumber}: ${data.reason}`,
              }
            : t
        );
        posTransactionsRef.current = nextTxs;
        setPosTransactions(nextTxs);
        payload.posTransactions = nextTxs;
      }
    }

    const newCN: CreditNote = {
      id: `cn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      creditNoteNumber,
      type: isDirectRefund ? 'REFUND' : 'CREDIT_NOTE',
      sourceType: data.sourceType || (linkedInvId ? 'INVOICE' : data.merchantOrderId ? 'MERCHANT_ORDER' : data.posTransactionId ? 'POS_RECEIPT' : 'STANDALONE'),
      issueDate,
      customerId: data.customerId || '',
      customerName: data.customerName,
      customerTradingName: data.customerTradingName || data.customerName,
      customerVat: data.customerVat || '',
      branchId: data.branchId,
      branchName: data.branchName,
      invoiceId: linkedInvId,
      invoiceNumber: linkedInvNum,
      merchantOrderId: data.merchantOrderId,
      merchantOrderNumber: data.merchantOrderNumber,
      posTransactionId: data.posTransactionId,
      posReceiptNumber: data.posReceiptNumber,
      items: normalizedItems,
      subtotal,
      vatTotal,
      grandTotal,
      reason: data.reason,
      settlementMethod: data.settlementMethod,
      refundReference: data.refundReference || '',
      restockItems: Boolean(data.restockItems),
      restocked: didRestock,
      journalEntryId,
      stockMovementIds,
      status: isDirectRefund ? 'Refunded' : invoiceApplied ? 'Applied' : 'Issued',
      notes: data.notes || '',
      originalInvoiceSnapshot,
      updatedInvoiceSnapshot,
      createdBy: currentUser?.name || 'Admin',
      createdAt: nowIso,
    };

    const nextCreditNotes = [newCN, ...creditNotesRef.current];
    creditNotesRef.current = nextCreditNotes;
    setCreditNotes(nextCreditNotes);
    payload.creditNotes = nextCreditNotes;

    persistToLocal(payload);
    await syncToCloud(payload);

    // Personalised Client push notification for Credit Note / Refund
    {
      const targetIds: string[] = [];
      const targetEmails: string[] = [];
      const linkedInv = linkedInvId ? invoicesRef.current.find((i) => i.id === linkedInvId) : undefined;
      const linkedInvMerchant = linkedInv?.merchantId
        ? usersRef.current.find((u) => u.id === linkedInv.merchantId)
        : undefined;
      if (linkedInv?.merchantId && linkedInvMerchant?.merchantAccessLevel !== 'staff') {
        targetIds.push(linkedInv.merchantId);
      }
      if (linkedInv?.merchantEmail && linkedInvMerchant?.merchantAccessLevel !== 'staff') {
        targetEmails.push(linkedInv.merchantEmail);
      }
      usersRef.current.forEach((u) => {
        if (u.role !== 'merchant' || u.merchantAccessLevel === 'staff') return;
        const matchId = data.customerId && (u.customerId === data.customerId || u.id === data.customerId);
        const matchName =
          data.customerName &&
          ((u.merchantStoreName && u.merchantStoreName.toLowerCase() === data.customerName.toLowerCase()) ||
            (u.customerName && u.customerName.toLowerCase() === data.customerName.toLowerCase()));
        if (matchId || matchName) {
          if (!targetIds.includes(u.id)) targetIds.push(u.id);
          if (u.email && !targetEmails.includes(u.email)) targetEmails.push(u.email);
        }
      });
      if (targetIds.length > 0 || targetEmails.length > 0) {
        void dispatchAppPushEvent({
          audience: 'client',
          eventType: 'credit_notes',
          title: `${isDirectRefund ? 'Refund' : 'Credit Note'} Issued: ${newCN.creditNoteNumber}`,
          body: `${company.currency || 'R'}${newCN.grandTotal.toFixed(2)} (${newCN.reason})${newCN.invoiceNumber ? ` on ${newCN.invoiceNumber}` : ''}. Tap to view.`,
          url: '/?view=merchant&tab=credit-notes',
          tag: `cn-${newCN.id}`,
          targetUserIds: targetIds,
          targetEmails,
        });
      }
    }

    return newCN;
  };

  const reverseCreditNoteEffects = (cn: CreditNote): Partial<ERPDatabase> => {
    const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
    const payload: Partial<ERPDatabase> = {};
    if (cn.status === 'Voided') return payload;

    // 1. Reverse applied invoice credit & credit note reference
    if (cn.invoiceId) {
      const inv = invoicesRef.current.find((i) => i.id === cn.invoiceId);
      if (inv) {
        const nextCnNumbers = (inv.creditNoteNumbers || []).filter((n) => n !== cn.creditNoteNumber);
        const shouldReverseBalance = cn.settlementMethod === 'Apply to Invoice Balance';
        const nextCreditApplied = shouldReverseBalance
          ? Math.max(0, round2((Number(inv.creditApplied) || 0) - cn.grandTotal))
          : Number(inv.creditApplied) || 0;
        const nextBalanceDue = shouldReverseBalance
          ? Math.max(0, round2(inv.grandTotal - inv.amountPaid - nextCreditApplied))
          : inv.balanceDue;
        let nextStatus = inv.status;
        if (shouldReverseBalance) {
          if (nextBalanceDue <= 0.01) nextStatus = 'Paid';
          else if (inv.amountPaid + nextCreditApplied > 0) nextStatus = 'Partial';
          else nextStatus = 'Sent';
        }

        const nextInvoices = invoicesRef.current.map((i) =>
          i.id === inv.id
            ? {
                ...i,
                creditApplied: nextCreditApplied,
                creditNoteNumbers: nextCnNumbers,
                balanceDue: nextBalanceDue,
                status: nextStatus,
              }
            : i
        );
        invoicesRef.current = nextInvoices;
        setInvoices(nextInvoices);
        payload.invoices = nextInvoices;
      }
    }

    // 2. Reverse restocked inventory
    if (cn.restocked && cn.items.length > 0) {
      let nextProducts = [...productsRef.current];
      let nextStatuses = [...stockItemStatusesRef.current];
      let productsModified = false;
      let statusesModified = false;

      cn.items.forEach((it) => {
        const pIdx = nextProducts.findIndex(
          (p) =>
            (it.productId && p.id === it.productId) ||
            (it.sku && it.sku !== 'ADJ' && p.sku?.toLowerCase() === it.sku.toLowerCase()) ||
            p.name.toLowerCase() === it.description.toLowerCase()
        );
        if (pIdx >= 0) {
          nextProducts[pIdx] = {
            ...nextProducts[pIdx],
            stockOnHand: Math.max(0, round2((Number(nextProducts[pIdx].stockOnHand) || 0) - it.quantity)),
          };
          productsModified = true;
        }

        const sIdx = nextStatuses.findIndex(
          (s) =>
            (it.sku && it.sku !== 'ADJ' && s.sku?.toLowerCase() === it.sku.toLowerCase()) ||
            s.name.toLowerCase() === it.description.toLowerCase()
        );
        if (sIdx >= 0) {
          nextStatuses[sIdx] = {
            ...nextStatuses[sIdx],
            quantityOnHand: Math.max(0, round2((Number(nextStatuses[sIdx].quantityOnHand) || 0) - it.quantity)),
            updatedAt: new Date().toISOString(),
          };
          statusesModified = true;
        }
      });

      if (productsModified) {
        productsRef.current = nextProducts;
        setProducts(nextProducts);
        payload.products = nextProducts;
      }
      if (statusesModified) {
        stockItemStatusesRef.current = nextStatuses;
        setStockItemStatuses(nextStatuses);
        payload.stockItemStatuses = nextStatuses;
      }
      if (cn.stockMovementIds && cn.stockMovementIds.length > 0) {
        const idSet = new Set(cn.stockMovementIds);
        const nextMovements = stockMovementsRef.current.filter((m) => !idSet.has(m.id));
        stockMovementsRef.current = nextMovements;
        setStockMovements(nextMovements);
        payload.stockMovements = nextMovements;
      }
    }

    // 3. Remove linked auto-posted journal entry
    if (cn.journalEntryId) {
      const nextJournals = journalEntriesRef.current.filter((je) => je.id !== cn.journalEntryId);
      journalEntriesRef.current = nextJournals;
      setJournalEntries(nextJournals);
      payload.journalEntries = nextJournals;
    }

    return payload;
  };

  const voidCreditNote = async (id: string, voidReason?: string): Promise<void> => {
    const target = creditNotesRef.current.find((c) => c.id === id);
    if (!target || target.status === 'Voided') return;

    const payload = reverseCreditNoteEffects(target);
    const nextCreditNotes = creditNotesRef.current.map((c) =>
      c.id === id
        ? {
            ...c,
            status: 'Voided' as const,
            restocked: false,
            voidedAt: new Date().toISOString(),
            voidedBy: currentUser?.name || 'Admin',
            voidReason: voidReason || 'Voided by administrator',
          }
        : c
    );
    creditNotesRef.current = nextCreditNotes;
    setCreditNotes(nextCreditNotes);
    payload.creditNotes = nextCreditNotes;

    persistToLocal(payload);
    await syncToCloud(payload);
  };

  const deleteCreditNote = async (id: string): Promise<void> => {
    const target = creditNotesRef.current.find((c) => c.id === id);
    if (!target) return;

    const payload = reverseCreditNoteEffects(target);
    const nextCreditNotes = creditNotesRef.current.filter((c) => c.id !== id);
    creditNotesRef.current = nextCreditNotes;
    setCreditNotes(nextCreditNotes);
    payload.creditNotes = nextCreditNotes;

    persistToLocal(payload);
    await syncToCloud(payload);
  };

  // CRM Leads & Communications
  const createLead = async (data: any): Promise<Lead> => {
    const newL: Lead = {
      id: 'lead_' + Date.now(),
      title: data.title || '',
      companyName: data.companyName || '',
      contactPerson: data.contactPerson || '',
      email: data.email || '',
      phone: data.phone || '',
      stage: data.stage || 'New',
      estimatedValue: Number(data.estimatedValue) || 0,
      probability: Number(data.probability) || 20,
      notes: data.notes || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const nextLeads = [newL, ...leads];
    setLeads(nextLeads);
    persistToLocal({ leads: nextLeads });
    await syncToCloud({ leads: nextLeads });

    return newL;
  };

  const updateLead = async (id: string, data: any): Promise<Lead> => {
    let resL: Lead | null = null;
    const nextLeads = leads.map((l) => {
      if (l.id === id) {
        const mod = { ...l, ...data, updatedAt: new Date().toISOString() };
        resL = mod;
        return mod;
      }
      return l;
    });

    setLeads(nextLeads);
    persistToLocal({ leads: nextLeads });
    await syncToCloud({ leads: nextLeads });

    return resL || (data as Lead);
  };

  const deleteLead = async (id: string) => {
    const nextLeads = leads.filter((l) => l.id !== id);
    setLeads(nextLeads);
    persistToLocal({ leads: nextLeads });
    await syncToCloud({ leads: nextLeads });
  };

  const addCommunication = async (data: any): Promise<CommunicationLog> => {
    const newComm: CommunicationLog = {
      id: 'comm_' + Date.now(),
      targetType: data.targetType || 'customer',
      targetId: data.targetId || '',
      targetName: data.targetName || '',
      type: data.type || 'Email',
      subject: data.subject || '',
      content: data.content || '',
      direction: data.direction || 'Outbound',
      date: data.date || new Date().toISOString(),
      author: currentUser?.name || 'System User',
    };

    const nextComms = [newComm, ...communications];
    setCommunications(nextComms);
    persistToLocal({ communications: nextComms });
    await syncToCloud({ communications: nextComms });

    void dispatchAppPushEvent({
      audience: 'admin',
      eventType: 'message',
      title: `New Message: ${newComm.subject || newComm.type}`,
      body: `${newComm.targetName || 'Client'}: ${(newComm.content || '').slice(0, 140)}`,
      url: '/?view=admin&module=crm',
      tag: `comm-${newComm.id}`,
    });

    // If outbound message targets a linked merchant, also notify that specific client
    if (newComm.direction === 'Outbound' && (newComm.targetId || newComm.targetName)) {
      const targetMerchants = usersRef.current.filter(
        (u) =>
          u.role === 'merchant' &&
          ((newComm.targetId && (u.id === newComm.targetId || u.customerId === newComm.targetId)) ||
            (newComm.targetName &&
              (u.merchantStoreName?.toLowerCase() === newComm.targetName.toLowerCase() ||
                u.name.toLowerCase() === newComm.targetName.toLowerCase())))
      );
      if (targetMerchants.length > 0) {
        void dispatchAppPushEvent({
          audience: 'client',
          eventType: 'messages',
          title: `Message from Savouré: ${newComm.subject || 'Account Update'}`,
          body: (newComm.content || 'You have a new update from the Savouré team.').slice(0, 160),
          url: '/?view=merchant&tab=my-orders',
          tag: `client-msg-${newComm.id}`,
          targetUserIds: targetMerchants.map((m) => m.id),
          targetEmails: targetMerchants.map((m) => m.email).filter(Boolean),
        });
      }
    }

    return newComm;
  };

  // Customer Enquiries (Website Cart & Trade Enquiries — Strictly Zero Prices)
  const createEnquiry = async (data: {
    source?: CustomerEnquiry['source'];
    customerName: string;
    companyName?: string;
    customerType: EnquiryCustomerType;
    email?: string;
    phone?: string;
    deliveryArea?: string;
    preferredSupplyFormat?: CustomerEnquiry['preferredSupplyFormat'];
    items?: Omit<EnquiryCartItem, 'id'>[];
    message?: string;
    staffNotes?: string;
  }): Promise<CustomerEnquiry> => {
    const now = new Date();
    const currentList = enquiriesRef.current || enquiries;
    const enquiryNumber = `ENQ-${now.getFullYear()}-${String(currentList.length + 1).padStart(4, '0')}`;
    const liveSettings = merchantSettingsRef.current || merchantSettings;
    const liveProducts = productsRef.current || products;

    const orderMoq = liveSettings.enforceMoq ? Math.max(0, Number(liveSettings.globalMinOrderQty || 0)) : 0;
    const lineMoq = liveSettings.enforceMoq ? Math.max(0, Number(liveSettings.globalMinLineQty || 0)) : 0;

    const normalizedItems: EnquiryCartItem[] = (data.items || []).map((it, idx) => {
      const matchedProduct = liveProducts.find(
        (p) => (it.productId && p.id === it.productId) || p.name.toLowerCase() === it.productName.toLowerCase()
      );
      const effectiveItemMoq = Math.max(
        Number(it.moqApplied || 0),
        Number(matchedProduct?.moq || 0),
        lineMoq
      );
      const qty = Math.max(1, Number(it.quantity) || 1);
      const belowMoq = effectiveItemMoq > 0 ? qty < effectiveItemMoq : false;
      return {
        id: `eqi_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 5)}`,
        productId: it.productId || matchedProduct?.id,
        sku: it.sku || matchedProduct?.sku,
        productName: it.productName,
        category: it.category || matchedProduct?.category,
        packSize: it.packSize || matchedProduct?.packSize,
        quantity: qty,
        supplyFormat: it.supplyFormat || 'Fresh',
        moqApplied: effectiveItemMoq > 0 ? effectiveItemMoq : undefined,
        belowMoq,
        notes: it.notes,
      };
    });

    const totalPacks = normalizedItems.reduce((sum, it) => sum + it.quantity, 0);
    const anyLineBelowMoq = normalizedItems.some((it) => it.belowMoq);
    const totalBelowOrderMoq = orderMoq > 0 && totalPacks > 0 && totalPacks < orderMoq;
    const moqStatus: CustomerEnquiry['moqStatus'] =
      normalizedItems.length === 0
        ? 'GENERAL_ENQUIRY'
        : anyLineBelowMoq || totalBelowOrderMoq
          ? 'BELOW_MOQ_RETAIL_PRICING'
          : 'WHOLESALE_MOQ_MET';

    let preferredSupplyFormat: CustomerEnquiry['preferredSupplyFormat'] =
      data.preferredSupplyFormat || 'Fresh';
    if (!data.preferredSupplyFormat && normalizedItems.length > 0) {
      const hasFresh = normalizedItems.some((it) => it.supplyFormat === 'Fresh');
      const hasFrozen = normalizedItems.some((it) => it.supplyFormat === 'Frozen (Retail Distribution)');
      if (hasFresh && hasFrozen) preferredSupplyFormat = 'Both / Mixed';
      else if (hasFrozen) preferredSupplyFormat = 'Frozen (Retail Distribution)';
      else preferredSupplyFormat = 'Fresh';
    }

    const newEnquiry: CustomerEnquiry = {
      id: 'enq_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      enquiryNumber,
      source: data.source || 'Website Cart',
      customerName: data.customerName.trim() || 'Website Visitor',
      companyName: data.companyName?.trim() || '',
      customerType: data.customerType || 'Individual',
      email: data.email?.trim() || '',
      phone: data.phone?.trim() || '',
      deliveryArea: data.deliveryArea?.trim() || '',
      preferredSupplyFormat,
      items: normalizedItems,
      totalPacks,
      moqStatus,
      erpOrderMoqSnapshot: orderMoq > 0 ? orderMoq : undefined,
      erpLineMoqSnapshot: lineMoq > 0 ? lineMoq : undefined,
      message: data.message?.trim() || '',
      status: 'NEW',
      staffNotes: data.staffNotes?.trim() || '',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const nextEnquiries = [newEnquiry, ...currentList];
    enquiriesRef.current = nextEnquiries;
    setEnquiries(nextEnquiries);
    persistToLocal({ enquiries: nextEnquiries });
    await syncToCloud({ enquiries: nextEnquiries });

    void dispatchAppPushEvent({
      audience: 'admin',
      eventType: 'client_request',
      title: `New Client Request: ${newEnquiry.enquiryNumber}`,
      body: `${newEnquiry.companyName || newEnquiry.customerName}${newEnquiry.totalPacks > 0 ? ` requested ${newEnquiry.totalPacks} packs` : ' submitted a trade enquiry'}. Tap to open.`,
      url: '/?view=admin&module=enquiries',
      tag: `enq-${newEnquiry.id}`,
    });

    return newEnquiry;
  };

  const updateEnquiryStatus = async (id: string, status: EnquiryStatus): Promise<void> => {
    const nextEnquiries = (enquiriesRef.current || enquiries).map((e) =>
      e.id === id ? { ...e, status, updatedAt: new Date().toISOString() } : e
    );
    enquiriesRef.current = nextEnquiries;
    setEnquiries(nextEnquiries);
    persistToLocal({ enquiries: nextEnquiries });
    await syncToCloud({ enquiries: nextEnquiries });
  };

  const updateEnquiryNotes = async (id: string, staffNotes: string): Promise<void> => {
    const nextEnquiries = (enquiriesRef.current || enquiries).map((e) =>
      e.id === id ? { ...e, staffNotes, updatedAt: new Date().toISOString() } : e
    );
    enquiriesRef.current = nextEnquiries;
    setEnquiries(nextEnquiries);
    persistToLocal({ enquiries: nextEnquiries });
    await syncToCloud({ enquiries: nextEnquiries });
  };

  const deleteEnquiry = async (id: string): Promise<void> => {
    const nextEnquiries = (enquiriesRef.current || enquiries).filter((e) => e.id !== id);
    enquiriesRef.current = nextEnquiries;
    setEnquiries(nextEnquiries);
    persistToLocal({ enquiries: nextEnquiries });
    await syncToCloud({ enquiries: nextEnquiries });
  };

  // Database Tools
  const purgeMockData = async () => {
    // Save an emergency pre-purge safety snapshot in Cloud Firestore before clearing
    try {
      const prePurgeSnapshot = sanitizeForCloud({
        users,
        company,
        merchantSettings,
        customers,
        products,
        categories,
        invoices,
        deliveryNotes,
        quotations,
        payments,
        creditNotes,
        enquiries,
        merchantOrders,
        merchantReports,
        showcaseProducts,
        posTransactions,
        posSessions,
        productionLines,
        productionBatches,
        leads,
        communications,
        staff,
        payrollPayouts,
        stockPurchases,
        stockItemStatuses,
        stockMovements,
        journalEntries,
        loginLogs,
        liveNews,
        backupSavedAt: new Date().toISOString(),
      });
      await setDoc(doc(db, 'erp_backups', 'pre_purge_snapshot'), prePurgeSnapshot, { merge: false });
    } catch {}

    const cleanUsers = users.filter((u) => u.role === 'super_admin');
    const finalUsers = cleanUsers.length > 0 ? cleanUsers : [MASTER_ADMIN_USER];

    setUsers(finalUsers);
    setCustomers([]);
    setProducts([]);
    setCategories([]);
    setInvoices([]);
    setDeliveryNotes([]);
    setQuotations([]);
    setPayments([]);
    creditNotesRef.current = [];
    setCreditNotes([]);
    enquiriesRef.current = [];
    setEnquiries([]);
    setMerchantOrders([]);
    setMerchantReports([]);
    setShowcaseProducts([]);
    setPosTransactions([]);
    setPosSessions([]);
    setProductionLines([]);
    setProductionBatches([]);
    setLeads([]);
    setCommunications([]);
    setStaff([]);
    setPayrollPayouts([]);
    setStockPurchases([]);
    setStockItemStatuses([]);
    setStockMovements([]);
    setJournalEntries([]);
    setLoginLogs([]);
    liveNewsRef.current = [];
    setLiveNews([]);

    const purgedData: Partial<ERPDatabase> = {
      users: finalUsers,
      customers: [],
      products: [],
      categories: [],
      invoices: [],
      deliveryNotes: [],
      quotations: [],
      payments: [],
      creditNotes: [],
      enquiries: [],
      merchantOrders: [],
      merchantReports: [],
      showcaseProducts: [],
      posTransactions: [],
      posSessions: [],
      productionLines: [],
      productionBatches: [],
      leads: [],
      communications: [],
      staff: [],
      payrollPayouts: [],
      attendanceRecords: [],
      stockPurchases: [],
      stockItemStatuses: [],
      stockMovements: [],
      journalEntries: [],
      loginLogs: [],
      liveNews: [],
    };
    try {
      localStorage.removeItem('savoure_merchant_reports');
    } catch {}
    persistToLocal(purgedData);
    await syncToCloud(purgedData);
    await safeFetchJson('/api/database/purge', { method: 'POST' }).catch(() => {});
  };

  const restoreBackup = async (importedDb: ERPDatabase) => {
    if (importedDb.company) setCompany(importedDb.company);
    if (importedDb.merchantSettings) {
      const normalized = normalizeMerchantSettings(importedDb.merchantSettings);
      merchantSettingsRef.current = normalized;
      setMerchantSettings(normalized);
    }
    if (importedDb.customers) setCustomers(importedDb.customers);
    if (importedDb.products) {
      const normalizedProducts = importedDb.products.map((p, i) => normalizeProduct(p, i));
      productsRef.current = normalizedProducts;
      setProducts(normalizedProducts);
    }
    if (importedDb.categories) setCategories(importedDb.categories);
    if (importedDb.invoices) {
      invoicesRef.current = importedDb.invoices;
      setInvoices(importedDb.invoices);
    }
    if (importedDb.deliveryNotes) setDeliveryNotes(importedDb.deliveryNotes);
    if (importedDb.quotations) setQuotations(importedDb.quotations);
    if (importedDb.payments) setPayments(importedDb.payments);
    if (importedDb.creditNotes) {
      creditNotesRef.current = importedDb.creditNotes;
      setCreditNotes(importedDb.creditNotes);
    }
    if (importedDb.enquiries) {
      enquiriesRef.current = importedDb.enquiries;
      setEnquiries(importedDb.enquiries);
    }
    if (importedDb.merchantOrders) setMerchantOrders(importedDb.merchantOrders);
    if (importedDb.merchantReports) setMerchantReports(importedDb.merchantReports);
    if (importedDb.showcaseProducts) setShowcaseProducts(importedDb.showcaseProducts);
    if (importedDb.posTransactions) {
      posTransactionsRef.current = importedDb.posTransactions;
      setPosTransactions(importedDb.posTransactions);
    }
    if (importedDb.posSessions) setPosSessions(importedDb.posSessions);
    if (importedDb.productionLines) setProductionLines(importedDb.productionLines);
    if (importedDb.productionBatches) setProductionBatches(importedDb.productionBatches);
    if (importedDb.leads) setLeads(importedDb.leads);
    if (importedDb.communications) setCommunications(importedDb.communications);
    if (importedDb.users) {
      usersRef.current = importedDb.users;
      setUsers(importedDb.users);
    }
    if (importedDb.staff) {
      staffRef.current = importedDb.staff;
      setStaff(importedDb.staff);
    }
    if (importedDb.payrollPayouts) setPayrollPayouts(importedDb.payrollPayouts);
    if (importedDb.attendanceRecords) {
      attendanceRecordsRef.current = importedDb.attendanceRecords;
      setAttendanceRecords(importedDb.attendanceRecords);
    }
    if (importedDb.stockPurchases) setStockPurchases(importedDb.stockPurchases);
    if (importedDb.stockItemStatuses) {
      stockItemStatusesRef.current = importedDb.stockItemStatuses;
      setStockItemStatuses(importedDb.stockItemStatuses);
    }
    if (importedDb.stockMovements) {
      stockMovementsRef.current = importedDb.stockMovements;
      setStockMovements(importedDb.stockMovements);
    }
    if (importedDb.journalEntries) {
      journalEntriesRef.current = importedDb.journalEntries;
      setJournalEntries(importedDb.journalEntries);
    }
    if (importedDb.liveNews) {
      liveNewsRef.current = importedDb.liveNews;
      setLiveNews(importedDb.liveNews);
    }
    persistToLocal(importedDb);
    await syncToCloud(importedDb);
  };

  // Staff & Payroll / Overtime Actions
  const createStaffMember = async (data: Partial<StaffMember>): Promise<StaffMember> => {
    console.log('[StaffPayroll] Initiating staff member registration:', {
      name: data.name,
      employeeCode: data.employeeCode,
      role: data.role,
      department: data.department,
    });

    const newStaff: StaffMember = {
      id: 'stf_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      employeeCode: data.employeeCode || `STF-${String(staff.length + 1).padStart(3, '0')}`,
      name: data.name || 'Staff Member',
      idNumber: data.idNumber || '',
      role: data.role || 'Bakery Production',
      department: data.department || 'Production',
      phone: data.phone || '',
      email: data.email || '',
      employmentType: data.employmentType || 'Full-time',
      basicSalary: Number(data.basicSalary) || 0,
      hourlyRate: Number(data.hourlyRate) || 0,
      overtimeHourlyRate: Number(data.overtimeHourlyRate) || (Number(data.hourlyRate) || 0) * 1.5,
      bankName: data.bankName || 'Standard Bank',
      accountHolder: data.accountHolder || data.name || '',
      accountNumber: data.accountNumber || '',
      branchCode: data.branchCode || '',
      startDate: data.startDate || new Date().toISOString().split('T')[0],
      status: data.status || 'Active',
      notes: data.notes || '',
    };

    console.log('[StaffPayroll] Persisting staff member to local cache & Cloud Firestore:', newStaff.id);
    const nextStaff = [newStaff, ...staff];
    setStaff(nextStaff);
    persistToLocal({ staff: nextStaff });
    await syncToCloud({ staff: nextStaff });
    console.log('[StaffPayroll] Staff member registration saved successfully:', newStaff.name, `(${newStaff.employeeCode})`);
    return newStaff;
  };

  const updateStaffMember = async (id: string, data: Partial<StaffMember>): Promise<StaffMember> => {
    console.log('[StaffPayroll] Updating staff member id:', id, data);
    let res: StaffMember | null = null;
    const nextStaff = staff.map((s) => {
      if (s.id === id) {
        const mod = { ...s, ...data };
        res = mod;
        return mod;
      }
      return s;
    });
    setStaff(nextStaff);
    persistToLocal({ staff: nextStaff });
    await syncToCloud({ staff: nextStaff });
    console.log('[StaffPayroll] Staff member updated and persisted to cloud:', id);
    return res || (data as StaffMember);
  };

  const deleteStaffMember = async (id: string): Promise<void> => {
    console.log('[StaffPayroll] Deleting staff member id:', id);
    const nextStaff = staff.filter((s) => s.id !== id);
    setStaff(nextStaff);
    persistToLocal({ staff: nextStaff });
    await syncToCloud({ staff: nextStaff });
    console.log('[StaffPayroll] Staff member removed and persisted to cloud:', id);
  };

  const createPayrollPayout = async (data: Partial<PayrollPayout>): Promise<PayrollPayout> => {
    const basic = Number(data.basicSalary) || 0;
    const otHours = Number(data.overtimeHours) || 0;
    const otRate = Number(data.overtimeRate) || 0;
    const otPay = Math.round(otHours * otRate * 100) / 100;
    const bonus = Number(data.bonusAmount) || 0;
    const deduct = Number(data.deductions) || 0;
    const net = Math.round((basic + otPay + bonus - deduct) * 100) / 100;

    const newPayout: PayrollPayout = {
      id: 'pay_' + Date.now(),
      payoutNumber: data.payoutNumber || `PAY-${new Date().getFullYear()}-${String(payrollPayouts.length + 1).padStart(4, '0')}`,
      staffId: data.staffId || '',
      staffName: data.staffName || '',
      role: data.role || 'Staff Member',
      month: data.month || new Date().toISOString().slice(0, 7),
      basicSalary: basic,
      overtimeHours: otHours,
      overtimeRate: otRate,
      overtimePay: otPay,
      bonusAmount: bonus,
      deductions: deduct,
      netPayout: net,
      paymentDate: data.paymentDate || new Date().toISOString().split('T')[0],
      paymentMethod: data.paymentMethod || 'EFT / Bank Transfer',
      status: data.status || 'Paid',
      reference: data.reference || `SAL-${data.month || new Date().toISOString().slice(0, 7)}`,
      notes: data.notes || '',
      createdAt: new Date().toISOString(),
    };
    const nextPayouts = [newPayout, ...payrollPayouts];
    setPayrollPayouts(nextPayouts);
    persistToLocal({ payrollPayouts: nextPayouts });
    await syncToCloud({ payrollPayouts: nextPayouts });
    return newPayout;
  };

  const updatePayrollPayout = async (id: string, data: Partial<PayrollPayout>): Promise<PayrollPayout> => {
    let res: PayrollPayout | null = null;
    const nextPayouts = payrollPayouts.map((p) => {
      if (p.id === id) {
        const basic = data.basicSalary !== undefined ? Number(data.basicSalary) : p.basicSalary;
        const otHours = data.overtimeHours !== undefined ? Number(data.overtimeHours) : p.overtimeHours;
        const otRate = data.overtimeRate !== undefined ? Number(data.overtimeRate) : p.overtimeRate;
        const otPay = Math.round(otHours * otRate * 100) / 100;
        const bonus = data.bonusAmount !== undefined ? Number(data.bonusAmount) : p.bonusAmount;
        const deduct = data.deductions !== undefined ? Number(data.deductions) : p.deductions;
        const net = Math.round((basic + otPay + bonus - deduct) * 100) / 100;

        const mod: PayrollPayout = {
          ...p,
          ...data,
          basicSalary: basic,
          overtimeHours: otHours,
          overtimeRate: otRate,
          overtimePay: otPay,
          bonusAmount: bonus,
          deductions: deduct,
          netPayout: net,
        };
        res = mod;
        return mod;
      }
      return p;
    });
    setPayrollPayouts(nextPayouts);
    persistToLocal({ payrollPayouts: nextPayouts });
    await syncToCloud({ payrollPayouts: nextPayouts });
    return res || (data as PayrollPayout);
  };

  const deletePayrollPayout = async (id: string): Promise<void> => {
    const nextPayouts = payrollPayouts.filter((p) => p.id !== id);
    setPayrollPayouts(nextPayouts);
    persistToLocal({ payrollPayouts: nextPayouts });
    await syncToCloud({ payrollPayouts: nextPayouts });
  };

  // ----------------------------------------------------
  // Worker QR Clock-In / Clock-Out Attendance Methods (SAST)
  // ----------------------------------------------------
  const mergeAttendanceLists = (
    primary: AttendanceRecord[],
    secondary: AttendanceRecord[]
  ): AttendanceRecord[] => {
    const byId = new Map<string, AttendanceRecord>();
    for (const rec of secondary) {
      if (rec?.id) byId.set(rec.id, rec);
    }
    for (const rec of primary) {
      if (!rec?.id) continue;
      const existing = byId.get(rec.id);
      if (
        !existing ||
        new Date(rec.updatedAt || rec.createdAt || 0).getTime() >=
          new Date(existing.updatedAt || existing.createdAt || 0).getTime()
      ) {
        byId.set(rec.id, rec);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.clockInIso).getTime() - new Date(a.clockInIso).getTime()
    );
  };

  const refreshAttendanceFromServer = useCallback(async () => {
    const res = await safeFetchJson<{ records?: AttendanceRecord[] }>('/api/attendance', {
      cache: 'no-store',
    });
    if (res.ok && Array.isArray(res.data?.records)) {
      const merged = mergeAttendanceLists(res.data.records, attendanceRecordsRef.current);
      const changed =
        merged.length !== attendanceRecordsRef.current.length ||
        JSON.stringify(merged.slice(0, 10)) !==
          JSON.stringify(attendanceRecordsRef.current.slice(0, 10));
      if (changed) {
        attendanceRecordsRef.current = merged;
        setAttendanceRecords(merged);
        persistToLocal({ attendanceRecords: merged });
        syncToCloud({ attendanceRecords: merged }).catch(() => {});
      }
    }
  }, [persistToLocal, syncToCloud]);

  const recordWorkerClockAction = async (params: {
    employeeId: string;
    action: 'in' | 'out';
    note?: string;
  }): Promise<{
    ok: boolean;
    record?: AttendanceRecord;
    error?: string;
    pushNotifiedDevices?: number;
  }> => {
    const cleanId = params.employeeId.trim();
    if (!cleanId) {
      return { ok: false, error: 'Please enter your Employee ID.' };
    }

    const localStaffMatch = findStaffByEmployeeId(staffRef.current, cleanId);

    const apiRes = await safeFetchJson<{
      success?: boolean;
      record?: AttendanceRecord;
      pushNotifiedDevices?: number;
      error?: string;
    }>('/api/attendance/clock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeId: cleanId,
        action: params.action,
        note: params.note || '',
        staffFallback: localStaffMatch
          ? {
              id: localStaffMatch.id,
              employeeCode: localStaffMatch.employeeCode,
              name: localStaffMatch.name,
              role: localStaffMatch.role,
              department: localStaffMatch.department || 'Production',
              phone: localStaffMatch.phone,
              employmentType: localStaffMatch.employmentType,
              basicSalary: localStaffMatch.basicSalary,
              hourlyRate: localStaffMatch.hourlyRate,
              overtimeHourlyRate: localStaffMatch.overtimeHourlyRate,
              status: localStaffMatch.status,
            }
          : undefined,
      }),
    });

    if (apiRes.ok && apiRes.data?.record) {
      const savedRecord = apiRes.data.record;
      const merged = mergeAttendanceLists([savedRecord], attendanceRecordsRef.current);
      attendanceRecordsRef.current = merged;
      setAttendanceRecords(merged);
      persistToLocal({ attendanceRecords: merged });
      await syncToCloud({ attendanceRecords: merged });
      return {
        ok: true,
        record: savedRecord,
        pushNotifiedDevices: apiRes.data.pushNotifiedDevices || 0,
      };
    }

    if (apiRes.status >= 400 && apiRes.status < 500) {
      return { ok: false, error: apiRes.error || 'Could not record attendance.' };
    }

    if (!localStaffMatch) {
      return {
        ok: false,
        error: `Employee ID "${cleanId}" was not found. Please check your Employee ID (e.g. STF-001) or ask your manager.`,
      };
    }
    if (localStaffMatch.status === 'Terminated') {
      return { ok: false, error: `${localStaffMatch.name} is inactive and cannot clock in or out.` };
    }

    const saNow = getSouthAfricaTimestamp();
    const existingList = attendanceRecordsRef.current;
    const openIdx = existingList.findIndex(
      (r) =>
        r.status === 'CLOCKED_IN' &&
        (r.staffId === localStaffMatch.id ||
          r.employeeCode.toUpperCase() === localStaffMatch.employeeCode.toUpperCase())
    );

    if (params.action === 'in') {
      if (openIdx !== -1) {
        const open = existingList[openIdx];
        return {
          ok: false,
          error: `${localStaffMatch.name} is already clocked in since ${open.clockInSaTime.slice(0, 5)} SAST on ${open.clockInSaDateDisplay}.`,
        };
      }
      const newRec: AttendanceRecord = {
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        staffId: localStaffMatch.id,
        employeeCode: localStaffMatch.employeeCode,
        staffName: localStaffMatch.name,
        role: localStaffMatch.role,
        department: localStaffMatch.department || 'Production',
        saDate: saNow.saDate,
        saMonth: saNow.saMonth,
        clockInIso: saNow.iso,
        clockInSaTime: saNow.saTime,
        clockInSaDateDisplay: saNow.saDateDisplay,
        status: 'CLOCKED_IN',
        source: 'QR_CLOCK_IN',
        clockInNote: params.note?.trim() || undefined,
        createdAt: saNow.iso,
        updatedAt: saNow.iso,
      };
      const next = [newRec, ...existingList];
      attendanceRecordsRef.current = next;
      setAttendanceRecords(next);
      persistToLocal({ attendanceRecords: next });
      await syncToCloud({ attendanceRecords: next });
      dispatchAppPushEvent({
        audience: 'admin',
        eventType: 'staff_attendance',
        title: `Clock In: ${localStaffMatch.name} (${localStaffMatch.employeeCode})`,
        body: `${localStaffMatch.department || localStaffMatch.role} · ${saNow.saTimeShort} SAST · ${saNow.saDateDisplay}`,
        url: '/?view=admin&module=attendance&sub=live-register',
      });
      return { ok: true, record: newRec };
    }

    if (openIdx === -1) {
      return {
        ok: false,
        error: `No active Clock-In found for ${localStaffMatch.name}. Please scan the Clock-In QR code first.`,
      };
    }

    const openShift = existingList[openIdx];
    const durationMinutes = Math.max(
      1,
      Math.round((new Date(saNow.iso).getTime() - new Date(openShift.clockInIso).getTime()) / 60000)
    );
    const { regularMinutes, overtimeMinutes } = splitRegularAndOvertime(durationMinutes);
    const completedRec: AttendanceRecord = {
      ...openShift,
      clockOutIso: saNow.iso,
      clockOutSaTime: saNow.saTime,
      clockOutSaDateDisplay: saNow.saDateDisplay,
      durationMinutes,
      regularMinutes,
      overtimeMinutes,
      status: 'COMPLETED',
      source: 'QR_CLOCK_OUT',
      clockOutNote: params.note?.trim() || undefined,
      updatedAt: saNow.iso,
    };
    const next = existingList.map((r, idx) => (idx === openIdx ? completedRec : r));
    attendanceRecordsRef.current = next;
    setAttendanceRecords(next);
    persistToLocal({ attendanceRecords: next });
    await syncToCloud({ attendanceRecords: next });
    dispatchAppPushEvent({
      audience: 'admin',
      eventType: 'staff_attendance',
      title: `Clock Out: ${localStaffMatch.name} (${localStaffMatch.employeeCode})`,
      body: `Clocked out at ${saNow.saTimeShort} SAST · Shift: ${formatDurationHM(durationMinutes)} · ${saNow.saDateDisplay}`,
      url: '/?view=admin&module=attendance&sub=live-register',
    });
    return { ok: true, record: completedRec };
  };

  const adminManualClockOut = async (recordId: string, note?: string) => {
    const target = attendanceRecordsRef.current.find((r) => r.id === recordId);
    if (!target || target.status === 'COMPLETED') return;

    const saNow = getSouthAfricaTimestamp();
    const durationMinutes = Math.max(
      1,
      Math.round((new Date(saNow.iso).getTime() - new Date(target.clockInIso).getTime()) / 60000)
    );
    const { regularMinutes, overtimeMinutes } = splitRegularAndOvertime(durationMinutes);

    const updatedRec: AttendanceRecord = {
      ...target,
      clockOutIso: saNow.iso,
      clockOutSaTime: saNow.saTime,
      clockOutSaDateDisplay: saNow.saDateDisplay,
      durationMinutes,
      regularMinutes,
      overtimeMinutes,
      status: 'COMPLETED',
      source: 'ADMIN_MANUAL',
      clockOutNote: note?.trim() || 'Closed manually by manager',
      updatedAt: saNow.iso,
    };

    const next = attendanceRecordsRef.current.map((r) => (r.id === recordId ? updatedRec : r));
    attendanceRecordsRef.current = next;
    setAttendanceRecords(next);
    persistToLocal({ attendanceRecords: next });
    await syncToCloud({ attendanceRecords: next });
  };

  const deleteAttendanceRecord = async (recordId: string) => {
    const next = attendanceRecordsRef.current.filter((r) => r.id !== recordId);
    attendanceRecordsRef.current = next;
    setAttendanceRecords(next);
    persistToLocal({ attendanceRecords: next });
    await syncToCloud({ attendanceRecords: next });
  };

  // Stock Capturing, Slips & Inventory Management
  const createStockPurchase = async (data: Partial<StockPurchase>): Promise<StockPurchase> => {
    const items = data.items || [];
    const totalAmount = items.reduce((acc, it) => acc + (Number(it.totalCost) || Number(it.quantity) * Number(it.unitCost)), 0);

    const newPurchase: StockPurchase = {
      id: 'pur_' + Date.now(),
      purchaseNumber: data.purchaseNumber || `PUR-${new Date().getFullYear()}-${String(stockPurchases.length + 1).padStart(4, '0')}`,
      supplierName: data.supplierName || 'General Supplier',
      supplierInvoiceNumber: data.supplierInvoiceNumber || '',
      purchaseDate: data.purchaseDate || new Date().toISOString().split('T')[0],
      branchName: data.branchName || 'Main Bakery',
      items,
      totalAmount: Math.round(totalAmount * 100) / 100,
      paymentMethod: data.paymentMethod || 'EFT',
      slipImageUrl: data.slipImageUrl || '',
      notes: data.notes || '',
      recordedBy: currentUser?.name || 'Administrator',
      createdAt: new Date().toISOString(),
    };

    const nextPurchases = [newPurchase, ...stockPurchases];
    setStockPurchases(nextPurchases);

    // Also automatically create/update stock item tracking per branch
    let updatedStatuses = [...stockItemStatuses];
    items.forEach((item) => {
      const existing = updatedStatuses.find(
        (s) => s.name.toLowerCase() === item.itemName.toLowerCase() && s.branchName === newPurchase.branchName
      );
      if (existing) {
        existing.quantityOnHand = (Number(existing.quantityOnHand) || 0) + Number(item.quantity);
        existing.isFinished = false;
        existing.lastPurchasedAt = newPurchase.purchaseDate;
        existing.updatedAt = new Date().toISOString();
      } else {
        updatedStatuses.push({
          id: 'stk_' + Date.now() + Math.random().toString(36).substr(2, 4),
          name: item.itemName,
          category: item.category || 'Bakery Ingredients',
          branchName: newPurchase.branchName,
          quantityOnHand: Number(item.quantity) || 0,
          unit: item.unit || 'kg',
          isFinished: false,
          lastPurchasedAt: newPurchase.purchaseDate,
          updatedAt: new Date().toISOString(),
        });
      }
    });

    setStockItemStatuses(updatedStatuses);
    persistToLocal({ stockPurchases: nextPurchases, stockItemStatuses: updatedStatuses });
    await syncToCloud({ stockPurchases: nextPurchases, stockItemStatuses: updatedStatuses });
    return newPurchase;
  };

  const deleteStockPurchase = async (id: string): Promise<void> => {
    const nextPurchases = stockPurchases.filter((p) => p.id !== id);
    setStockPurchases(nextPurchases);
    persistToLocal({ stockPurchases: nextPurchases });
    await syncToCloud({ stockPurchases: nextPurchases });
  };

  const updateStockItemStatus = async (id: string, data: Partial<StockItemStatus>): Promise<StockItemStatus> => {
    let res: StockItemStatus | null = null;
    const nextStatuses = stockItemStatuses.map((s) => {
      if (s.id === id) {
        const mod = { ...s, ...data, updatedAt: new Date().toISOString() };
        res = mod;
        return mod;
      }
      return s;
    });
    setStockItemStatuses(nextStatuses);
    persistToLocal({ stockItemStatuses: nextStatuses });
    await syncToCloud({ stockItemStatuses: nextStatuses });
    return res || (data as StockItemStatus);
  };

  const markStockAsFinished = async (id: string): Promise<void> => {
    const nextStatuses = stockItemStatuses.map((s) => {
      if (s.id === id) {
        return {
          ...s,
          quantityOnHand: 0,
          isFinished: true,
          lastFinishedAt: new Date().toISOString().split('T')[0],
          updatedAt: new Date().toISOString(),
        };
      }
      return s;
    });
    setStockItemStatuses(nextStatuses);
    persistToLocal({ stockItemStatuses: nextStatuses });
    await syncToCloud({ stockItemStatuses: nextStatuses });
  };

  const createStockItemStatus = async (data: Partial<StockItemStatus>): Promise<StockItemStatus> => {
    const newItem: StockItemStatus = {
      id: 'stk_' + Date.now(),
      sku: data.sku || `STK-${String(stockItemStatuses.length + 1).padStart(3, '0')}`,
      barcode: data.barcode || undefined,
      name: data.name || 'Raw Material',
      category: data.category || 'General',
      branchName: data.branchName || 'Main Bakery',
      quantityOnHand: Number(data.quantityOnHand) || 0,
      unit: data.unit || 'kg',
      isFinished: (Number(data.quantityOnHand) || 0) <= 0,
      minThreshold: data.minThreshold,
      notes: data.notes || '',
      updatedAt: new Date().toISOString(),
    };
    const next = [newItem, ...stockItemStatuses];
    setStockItemStatuses(next);
    persistToLocal({ stockItemStatuses: next });
    await syncToCloud({ stockItemStatuses: next });
    return newItem;
  };

  const deleteStockItemStatus = async (id: string): Promise<void> => {
    const next = stockItemStatuses.filter((s) => s.id !== id);
    setStockItemStatuses(next);
    persistToLocal({ stockItemStatuses: next });
    await syncToCloud({ stockItemStatuses: next });
  };

  const setStockQuantity = async (id: string, qty: number): Promise<void> => {
    const nextStatuses = stockItemStatuses.map((s) => {
      if (s.id === id) {
        return {
          ...s,
          quantityOnHand: qty,
          isFinished: qty <= 0,
          lastFinishedAt: qty <= 0 ? new Date().toISOString().split('T')[0] : s.lastFinishedAt,
          updatedAt: new Date().toISOString(),
        };
      }
      return s;
    });
    setStockItemStatuses(nextStatuses);
    persistToLocal({ stockItemStatuses: nextStatuses });
    await syncToCloud({ stockItemStatuses: nextStatuses });
  };

  // ------------------------------------------------------------------
  // South African Barcode Scanner & Stock Movements
  // ------------------------------------------------------------------
  const recordStockMovement = async (data: Partial<StockMovement>): Promise<StockMovement> => {
    const rawBarcode = (data.barcode || '').trim();
    const isSA = Boolean(rawBarcode && (rawBarcode.startsWith('600') || rawBarcode.startsWith('601')));
    const now = new Date();
    const year = now.getFullYear();
    const movementNumber =
      data.movementNumber || `SM-${year}-${String(stockMovements.length + 1).padStart(4, '0')}`;

    const quantity = Math.abs(Number(data.quantity) || 1);
    const movType = data.type || 'STOCK_IN';
    const sourceBranch = data.sourceBranch || 'Main Bakery';

    const newMovement: StockMovement = {
      id: 'sm_' + Date.now(),
      movementNumber,
      timestamp: data.timestamp || now.toISOString(),
      type: movType,
      barcode: rawBarcode,
      sku: data.sku || '',
      productName: data.productName || 'Stock Item',
      category: data.category || 'Bakery Pastry & Materials',
      quantity,
      unit: data.unit || 'packs',
      sourceBranch,
      destinationBranch: data.destinationBranch,
      batchNumber: data.batchNumber || '',
      reason: data.reason || '',
      notes: data.notes || '',
      recordedBy: currentUser?.name || 'Master Admin',
      costValue: data.costValue,
      isSouthAfricanBarcode: isSA,
    };

    const nextMovements = [newMovement, ...stockMovements];
    setStockMovements(nextMovements);

    // Automatically update stock levels on matching Product and StockItemStatus
    let nextProducts = [...products];
    let nextStatuses = [...stockItemStatuses];
    let productsModified = false;
    let statusesModified = false;

    // 1. Adjust finished product in catalog if barcode/sku matches
    if (rawBarcode || data.sku) {
      nextProducts = nextProducts.map((p) => {
        const matchBarcode = Boolean(rawBarcode && p.barcode && p.barcode.trim() === rawBarcode);
        const matchSku = Boolean(data.sku && p.sku && p.sku.toLowerCase() === data.sku.toLowerCase());
        const matchName = Boolean(data.productName && p.name.toLowerCase() === data.productName.toLowerCase());

        if (matchBarcode || matchSku || matchName) {
          productsModified = true;
          let newStock = p.stockOnHand;
          if (movType === 'STOCK_IN' || movType === 'RETURN') {
            newStock += quantity;
          } else if (movType === 'STOCK_OUT' || movType === 'WASTAGE') {
            newStock = Math.max(0, newStock - quantity);
          } else if (movType === 'ADJUSTMENT') {
            newStock = quantity;
          }
          return {
            ...p,
            stockOnHand: newStock,
            barcode: p.barcode || (rawBarcode ? rawBarcode : undefined),
          };
        }
        return p;
      });
    }

    // 2. Adjust or create branch StockItemStatus
    const existingStatusIdx = nextStatuses.findIndex((s) => {
      const matchBarcode = Boolean(rawBarcode && s.barcode && s.barcode.trim() === rawBarcode && s.branchName === sourceBranch);
      const matchName = Boolean(s.name.toLowerCase() === (data.productName || '').toLowerCase() && s.branchName === sourceBranch);
      return matchBarcode || matchName;
    });

    if (existingStatusIdx >= 0) {
      statusesModified = true;
      const cur = nextStatuses[existingStatusIdx];
      let newQty = cur.quantityOnHand;

      if (movType === 'STOCK_IN' || movType === 'RETURN') {
        newQty += quantity;
      } else if (movType === 'STOCK_OUT' || movType === 'WASTAGE') {
        newQty = Math.max(0, newQty - quantity);
      } else if (movType === 'ADJUSTMENT') {
        newQty = quantity;
      } else if (movType === 'TRANSFER') {
        newQty = Math.max(0, newQty - quantity);

        // Add to destination branch
        if (data.destinationBranch) {
          const destIdx = nextStatuses.findIndex(
            (s) =>
              (rawBarcode && s.barcode === rawBarcode && s.branchName === data.destinationBranch) ||
              (s.name.toLowerCase() === newMovement.productName.toLowerCase() && s.branchName === data.destinationBranch)
          );
          if (destIdx >= 0) {
            nextStatuses[destIdx] = {
              ...nextStatuses[destIdx],
              quantityOnHand: nextStatuses[destIdx].quantityOnHand + quantity,
              isFinished: false,
              updatedAt: now.toISOString(),
            };
          } else {
            nextStatuses.push({
              id: 'stk_' + Date.now() + '_dest',
              barcode: newMovement.barcode,
              sku: newMovement.sku,
              name: newMovement.productName,
              category: newMovement.category || cur.category,
              branchName: data.destinationBranch,
              quantityOnHand: quantity,
              unit: newMovement.unit || cur.unit,
              isFinished: false,
              updatedAt: now.toISOString(),
            });
          }
        }
      }

      nextStatuses[existingStatusIdx] = {
        ...cur,
        quantityOnHand: newQty,
        isFinished: newQty <= 0,
        lastFinishedAt: newQty <= 0 ? now.toISOString().split('T')[0] : cur.lastFinishedAt,
        barcode: cur.barcode || newMovement.barcode,
        updatedAt: now.toISOString(),
      };
    } else {
      // Create new tracking status item for this scanned item
      statusesModified = true;
      const initialQty = movType === 'STOCK_OUT' || movType === 'WASTAGE' ? 0 : quantity;
      nextStatuses.unshift({
        id: 'stk_' + Date.now(),
        barcode: newMovement.barcode,
        sku: newMovement.sku || `STK-${String(nextStatuses.length + 1).padStart(3, '0')}`,
        name: newMovement.productName,
        category: newMovement.category || 'Bakery Items',
        branchName: sourceBranch,
        quantityOnHand: initialQty,
        unit: newMovement.unit,
        isFinished: initialQty <= 0,
        notes: newMovement.notes || (isSA ? 'Retail Product' : ''),
        updatedAt: now.toISOString(),
      });
    }

    if (productsModified) setProducts(nextProducts);
    if (statusesModified) setStockItemStatuses(nextStatuses);

    const payloadToPersist: Partial<ERPDatabase> = {
      stockMovements: nextMovements,
      ...(productsModified ? { products: nextProducts } : {}),
      ...(statusesModified ? { stockItemStatuses: nextStatuses } : {}),
    };

    persistToLocal(payloadToPersist);
    await syncToCloud(payloadToPersist);

    return newMovement;
  };

  const deleteStockMovement = async (id: string): Promise<void> => {
    const next = stockMovements.filter((m) => m.id !== id);
    setStockMovements(next);
    persistToLocal({ stockMovements: next });
    await syncToCloud({ stockMovements: next });
  };

  const createJournalEntry = async (data: Partial<JournalEntry>): Promise<JournalEntry> => {
    const lines = data.lines || [];
    const totalDebit = lines.reduce((acc: number, l: any) => acc + (Number(l.debit) || 0), 0);
    const totalCredit = lines.reduce((acc: number, l: any) => acc + (Number(l.credit) || 0), 0);

    const newEntry: JournalEntry = {
      id: 'je_' + Date.now(),
      entryNumber: data.entryNumber || `JE-${new Date().getFullYear()}-${String(journalEntries.length + 1).padStart(4, '0')}`,
      date: data.date || new Date().toISOString().split('T')[0],
      reference: data.reference || '',
      description: data.description || 'General Journal Posting',
      lines,
      totalDebit,
      totalCredit,
      postedBy: currentUser?.name || 'Administrator',
      createdAt: new Date().toISOString(),
    };
    const next = [newEntry, ...journalEntries];
    setJournalEntries(next);
    persistToLocal({ journalEntries: next });
    await syncToCloud({ journalEntries: next });
    return newEntry;
  };

  const deleteJournalEntry = async (id: string): Promise<void> => {
    const next = journalEntries.filter((j) => j.id !== id);
    setJournalEntries(next);
    persistToLocal({ journalEntries: next });
    await syncToCloud({ journalEntries: next });
  };

  // ------------------------------------------------------------------
  // Merchant Orders & Real-time Push Notifications
  // ------------------------------------------------------------------
  const createMerchantOrder = async (data: Partial<MerchantOrder>): Promise<MerchantOrder> => {
    const now = new Date();
    const orderNumber = data.orderNumber || `ORD-${now.getFullYear()}-${String(merchantOrders.length + 1).padStart(4, '0')}`;
    const items = data.items || [];

    const liveUser = (currentUser && usersRef.current.find((u) => u.id === currentUser.id)) || currentUser;
    const liveSettings = merchantSettingsRef.current || merchantSettings;

    if (liveUser?.role === 'merchant') {
      const holdCheck = evaluateMerchantOutstandingHold({
        user: liveUser,
        users: usersRef.current,
        customers,
        invoices: invoicesRef.current,
        currency: company?.currency || 'R',
      });
      if (holdCheck.blocked) {
        throw new Error(
          holdCheck.isStaffAccount ? holdCheck.staffMessage : holdCheck.message
        );
      }

      const accessCheck = checkMerchantPortalAccess(liveSettings, liveUser, now, 'order');
      if (!accessCheck.allowed) {
        throw new Error(accessCheck.message);
      }

      const scheduleCheck = evaluateDeliveryScheduleConstraint({
        settings: liveSettings,
        user: liveUser,
        requestedDeliveryDate: data.requestedDeliveryDate,
        now,
      });
      if (scheduleCheck.enforced && !scheduleCheck.valid) {
        throw new Error(scheduleCheck.message);
      }
    }

    const moqCheck = evaluateMerchantOrderMOQ({
      items,
      products: productsRef.current,
      user: liveUser,
      settings: liveSettings,
      currency: company?.currency || 'R',
    });
    if (moqCheck.enforced && !moqCheck.valid) {
      throw new Error(moqCheck.violations[0] || 'Order does not meet Minimum Order Quantity (MOQ) rules.');
    }

    const subtotal = items.reduce((acc, it) => acc + (it.lineTotal || (it.quantity * it.unitPrice)), 0);
    const vat = 0; // South African staple bakery zero-rated/exempt default
    const total = subtotal + vat;

    const newOrder: MerchantOrder = {
      id: 'ord_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      orderNumber,
      merchantId: data.merchantId || currentUser?.id || 'mch_guest',
      merchantName: data.merchantName || currentUser?.name || 'Merchant Partner',
      merchantStoreName: data.merchantStoreName || currentUser?.merchantStoreName || 'Commercial Store',
      merchantEmail: data.merchantEmail || currentUser?.email || 'orders@savoure.co.za',
      merchantPhone: data.merchantPhone || (currentUser as any)?.merchantPhone || '061 364 5712',
      branch: data.branch || currentUser?.branch || 'Main Branch',
      deliveryAddress: data.deliveryAddress || currentUser?.deliveryAddress || 'Direct Store Delivery',
      requestedDeliveryDate: data.requestedDeliveryDate || new Date(Date.now() + 86400000 * 2).toISOString().split('T')[0],
      status: 'PENDING',
      distributionMode:
        data.distributionMode ||
        (items.some((i) => i.supplyFormat === 'Frozen (Retail Distribution)') &&
        items.some((i) => i.supplyFormat !== 'Frozen (Retail Distribution)')
          ? 'Mixed'
          : items.some((i) => i.supplyFormat === 'Frozen (Retail Distribution)')
            ? 'Frozen (Retail Distribution)'
            : 'Fresh'),
      items,
      subtotal,
      vat,
      total,
      specialInstructions: data.specialInstructions || '',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const nextOrders = [newOrder, ...merchantOrders];
    setMerchantOrders(nextOrders);
    persistToLocal({ merchantOrders: nextOrders });
    await syncToCloud({ merchantOrders: nextOrders });

    // Trigger Real-time Push Notification (FCM, Mobile Haptic, Sound Chime, Server)
    try {
      await dispatchOrderPushNotification(newOrder);
    } catch (e) {
      console.warn('Push notification trigger notice:', e);
    }

    return newOrder;
  };

  const updateMerchantOrderStatus = async (id: string, status: MerchantOrder['status']): Promise<MerchantOrder> => {
    let updated: MerchantOrder | null = null;
    const nextOrders = merchantOrders.map((o) => {
      if (o.id === id) {
        updated = { ...o, status, updatedAt: new Date().toISOString() };
        return updated;
      }
      return o;
    });
    setMerchantOrders(nextOrders);
    persistToLocal({ merchantOrders: nextOrders });
    await syncToCloud({ merchantOrders: nextOrders });

    const finalOrder = updated || merchantOrders.find((o) => o.id === id);
    if (finalOrder && (finalOrder.merchantId || finalOrder.merchantEmail)) {
      const statusLabelMap: Record<string, string> = {
        ACCEPTED: 'Accepted & Confirmed',
        PREPARING: 'In Bakery Production',
        DISPATCHED: 'Dispatched for Delivery',
        DELIVERED: 'Delivered',
        CANCELLED: 'Cancelled',
        PENDING: 'Pending Review',
      };
      const friendlyStatus = statusLabelMap[status] || status;
      const orderTargetIds: string[] = [];
      const orderTargetEmails: string[] = [];
      if (finalOrder.merchantId) orderTargetIds.push(finalOrder.merchantId);
      if (finalOrder.merchantEmail) orderTargetEmails.push(finalOrder.merchantEmail);
      const orderCreator = finalOrder.merchantId
        ? usersRef.current.find((u) => u.id === finalOrder.merchantId)
        : undefined;
      usersRef.current.forEach((u) => {
        if (u.role !== 'merchant') return;
        const sameCustomer =
          (orderCreator?.customerId && u.customerId === orderCreator.customerId) ||
          (orderCreator?.linkedCeoUserId && u.id === orderCreator.linkedCeoUserId) ||
          (u.linkedCeoUserId && u.linkedCeoUserId === finalOrder.merchantId);
        const sameStore =
          finalOrder.merchantStoreName &&
          ((u.merchantStoreName && u.merchantStoreName.toLowerCase() === finalOrder.merchantStoreName.toLowerCase()) ||
            (u.customerName && u.customerName.toLowerCase() === finalOrder.merchantStoreName.toLowerCase()));
        if (sameCustomer || sameStore) {
          if (!orderTargetIds.includes(u.id)) orderTargetIds.push(u.id);
          if (u.email && !orderTargetEmails.includes(u.email)) orderTargetEmails.push(u.email);
        }
      });
      void dispatchAppPushEvent({
        audience: 'client',
        eventType: 'order_updates',
        title: `Order ${finalOrder.orderNumber}: ${friendlyStatus}`,
        body: `Your order for ${company.currency || 'R'}${finalOrder.total.toFixed(2)} is now ${friendlyStatus.toLowerCase()}. Tap to track.`,
        url: '/?view=merchant&tab=my-orders',
        tag: `ord-status-${finalOrder.id}-${status}`,
        targetUserIds: orderTargetIds.length > 0 ? orderTargetIds : undefined,
        targetEmails: orderTargetEmails.length > 0 ? orderTargetEmails : undefined,
      });
    }

    return finalOrder!;
  };

  const deleteMerchantOrder = async (id: string): Promise<void> => {
    const nextOrders = merchantOrders.filter((o) => o.id !== id);
    setMerchantOrders(nextOrders);
    persistToLocal({ merchantOrders: nextOrders });
    await syncToCloud({ merchantOrders: nextOrders });
  };

  const convertOrderToInvoice = async (orderId: string): Promise<Invoice> => {
    const order = merchantOrders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found');

    const inv = await createInvoice({
      customerId: order.merchantId,
      customerName: order.merchantStoreName || order.merchantName,
      customerTradingName: order.merchantStoreName,
      billingAddress: order.deliveryAddress,
      deliveryAddress: order.deliveryAddress,
      branch: order.branch,
      items: order.items.map((it) => {
        const matchedProd = products.find(
          (p) =>
            (it.productId && p.id === it.productId) ||
            p.name.toLowerCase() === (it.productName || '').toLowerCase()
        );
        const lineSubtotal = Number(it.lineTotal) || Number(it.quantity) * Number(it.unitPrice);
        return {
          id: 'inv_it_' + Math.random().toString(36).substring(2, 9),
          productId: matchedProd?.id || it.productId || '',
          sku: matchedProd?.sku || 'SKU',
          description: it.productName,
          packSize: it.packSize || matchedProd?.packSize || 'Standard Pack',
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          vatRate: 0,
          discountPercent: 0,
          subtotal: lineSubtotal,
          vatAmount: 0,
          total: lineSubtotal,
          amount: lineSubtotal,
        };
      }),
      notes: `Generated from Merchant Order ${order.orderNumber}. ${order.specialInstructions || ''}`.trim(),
      merchantId: order.merchantId,
      merchantName: order.merchantName,
      merchantEmail: order.merchantEmail,
    });

    // Link invoice to order & set accepted status
    const nextOrders = merchantOrders.map((o) => o.id === orderId ? { ...o, status: 'ACCEPTED' as const, invoiceId: inv.id, updatedAt: new Date().toISOString() } : o);
    setMerchantOrders(nextOrders);
    persistToLocal({ merchantOrders: nextOrders });
    await syncToCloud({ merchantOrders: nextOrders });

    return inv;
  };

  // ------------------------------------------------------------------
  // Merchant Historical Reports & Statements Management
  // ------------------------------------------------------------------
  const saveMerchantReport = async (reportData: Partial<MerchantReport>): Promise<MerchantReport> => {
    const reportNumber = reportData.reportNumber || `SAV-RPT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const newReport: MerchantReport = {
      id: `rpt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      reportNumber,
      merchantId: reportData.merchantId || currentUser?.id || 'mch_usr',
      merchantName: reportData.merchantName || currentUser?.name || 'Commercial Merchant',
      merchantStoreName: reportData.merchantStoreName || currentUser?.merchantStoreName || 'Commercial Store',
      merchantEmail: reportData.merchantEmail || currentUser?.email,
      merchantPhone: reportData.merchantPhone || currentUser?.phone,
      branch: reportData.branch || currentUser?.branch || 'Main Branch',
      deliveryAddress: reportData.deliveryAddress || currentUser?.deliveryAddress,
      period: reportData.period || 'MONTHLY',
      periodLabel: reportData.periodLabel || 'Monthly Performance Report',
      startDate: reportData.startDate || new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0],
      endDate: reportData.endDate || new Date().toISOString().split('T')[0],
      generatedAt: new Date().toISOString(),
      totalOrderSpend: reportData.totalOrderSpend || 0,
      totalInvoiced: reportData.totalInvoiced || 0,
      totalPaid: reportData.totalPaid || 0,
      balanceDue: reportData.balanceDue || 0,
      ordersCount: reportData.ordersCount || 0,
      totalPacksOrdered: reportData.totalPacksOrdered || 0,
      deliveredOrdersCount: reportData.deliveredOrdersCount || 0,
      pendingOrdersCount: reportData.pendingOrdersCount || 0,
      fulfillmentRate: reportData.fulfillmentRate !== undefined ? reportData.fulfillmentRate : 100,
      avgOrderValue: reportData.avgOrderValue || 0,
      orders: reportData.orders || [],
      invoices: reportData.invoices || [],
      productSummaries: reportData.productSummaries || [],
      notes: reportData.notes || 'Official audited wholesale merchant statement. Certified by Savouré Foods.',
    };

    const nextReports = [newReport, ...merchantReports];
    setMerchantReports(nextReports);
    persistToLocal({ merchantReports: nextReports });
    try {
      localStorage.setItem('savoure_merchant_reports', JSON.stringify(nextReports));
    } catch (e) {}
    await syncToCloud({ merchantReports: nextReports });

    void dispatchAppPushEvent({
      audience: 'admin',
      eventType: 'message',
      title: `Merchant Report: ${newReport.merchantStoreName}`,
      body: `${newReport.merchantName} generated ${newReport.periodLabel} (${newReport.reportNumber}).`,
      url: '/?view=admin&module=merchant-orders',
      tag: `rpt-${newReport.id}`,
    });

    return newReport;
  };

  const deleteMerchantReport = async (id: string): Promise<void> => {
    const nextReports = merchantReports.filter((r) => r.id !== id);
    setMerchantReports(nextReports);
    persistToLocal({ merchantReports: nextReports });
    try {
      localStorage.setItem('savoure_merchant_reports', JSON.stringify(nextReports));
    } catch (e) {}
    await syncToCloud({ merchantReports: nextReports });
  };

  // ------------------------------------------------------------------
  // Website Showcase Products Manager
  // ------------------------------------------------------------------
  const addShowcaseProduct = async (item: Partial<ShowcaseProductItem>): Promise<ShowcaseProductItem> => {
    const newProduct: ShowcaseProductItem = {
      id: item.id || 'showcase_' + Date.now(),
      name: item.name || 'New Specialty',
      detail: item.detail || 'Artisanal Batch',
      tone: (item.tone as any) || 'roti',
      mark: (item.mark || (item.name || 'CRAFT').toUpperCase()),
      category: item.category || 'Bakery Specialty',
      tagline: item.tagline || 'Handcrafted fresh daily',
      description: item.description || 'Authentic traditional recipe with unbleached flour.',
      image: item.image || '/showcase/savoure-roti.png',
      packSpec: item.packSpec || 'Commercial Packs & Crates',
      sizeSpec: item.sizeSpec || 'Standard',
      tags: item.tags || ['Halal', 'Made with care'],
      highlights: item.highlights || ['Generational traditional recipe', '100% Halal certified'],
    };

    const nextShowcase = [...showcaseProducts, newProduct];
    setShowcaseProducts(nextShowcase);
    persistToLocal({ showcaseProducts: nextShowcase });
    await syncToCloud({ showcaseProducts: nextShowcase });
    return newProduct;
  };

  const updateShowcaseProduct = async (id: string, item: Partial<ShowcaseProductItem>): Promise<ShowcaseProductItem> => {
    let updated: ShowcaseProductItem | null = null;
    const nextShowcase = showcaseProducts.map((p) => {
      if (p.id === id) {
        updated = { ...p, ...item };
        return updated;
      }
      return p;
    });
    setShowcaseProducts(nextShowcase);
    persistToLocal({ showcaseProducts: nextShowcase });
    await syncToCloud({ showcaseProducts: nextShowcase });
    return updated || (showcaseProducts.find((p) => p.id === id)!);
  };

  const removeShowcaseProduct = async (id: string): Promise<void> => {
    const nextShowcase = showcaseProducts.filter((p) => p.id !== id);
    setShowcaseProducts(nextShowcase);
    persistToLocal({ showcaseProducts: nextShowcase });
    await syncToCloud({ showcaseProducts: nextShowcase });
  };

  const toggleShowcaseProductActive = async (id: string): Promise<boolean> => {
    const exists = showcaseProducts.some((p) => p.id === id);
    if (exists) {
      await removeShowcaseProduct(id);
      return false;
    } else {
      const defaultItem = SHOWCASE_COLLECTION.find((p) => p.id === id);
      if (defaultItem) {
        await addShowcaseProduct(defaultItem);
        return true;
      }
      return false;
    }
  };

  // ------------------------------------------------------------------
  // Point of Sale (POS) & Till Management
  // ------------------------------------------------------------------
  const activePOSSession = posSessions.find((s) => s.status === 'OPEN') || null;

  const openPOSSession = async (openingFloat: number, notes?: string): Promise<POSSession> => {
    const seq = posSessions.length + 1;
    const sessionNumber = `POS-SES-${String(seq).padStart(4, '0')}`;
    const newSession: POSSession = {
      id: `pos_ses_${Date.now()}`,
      sessionNumber,
      cashierId: currentUser?.id || 'usr_master_admin',
      cashierName: currentUser?.name || 'Master Admin',
      branch: currentUser?.branch || 'Main Bakery Counter',
      openedAt: new Date().toISOString(),
      openingFloat,
      cashSales: 0,
      cardSales: 0,
      eftSales: 0,
      totalSales: 0,
      transactionCount: 0,
      status: 'OPEN',
      notes,
    };
    const nextSessions = [newSession, ...posSessions];
    setPosSessions(nextSessions);
    persistToLocal({ posSessions: nextSessions });
    await syncToCloud({ posSessions: nextSessions });
    return newSession;
  };

  const closePOSSession = async (closingFloat: number, notes?: string): Promise<POSSession> => {
    if (!activePOSSession) throw new Error('No active POS session to close');
    const closed: POSSession = {
      ...activePOSSession,
      status: 'CLOSED',
      closedAt: new Date().toISOString(),
      closingFloat,
      notes: notes || activePOSSession.notes,
    };
    const nextSessions = posSessions.map((s) => (s.id === closed.id ? closed : s));
    setPosSessions(nextSessions);
    persistToLocal({ posSessions: nextSessions });
    await syncToCloud({ posSessions: nextSessions });
    return closed;
  };

  const createPOSTransaction = async (
    data: Omit<POSTransaction, 'id' | 'receiptNumber' | 'createdAt'>
  ): Promise<POSTransaction> => {
    const seq = posTransactions.length + 1;
    const year = new Date().getFullYear();
    const receiptNumber = `REC-${year}-${String(seq).padStart(4, '0')}`;

    const invNumber = getNextInvoiceNumber();
    const invoiceCustomer = data.customerName || 'Walk-in Retail Customer';

    const invoiceItems: LineItem[] = data.items.map((item) => {
      const lineSubtotal = item.unitPrice * item.quantity;
      const lineVat = item.vatApplicable ? lineSubtotal * 0.15 : 0;
      return {
        id: `inv_item_${Math.random().toString(36).substring(2, 9)}`,
        productId: item.productId,
        sku: item.sku || 'SKU-POS',
        description: item.productName,
        packSize: 'Standard Pack',
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        vatRate: item.vatApplicable ? 15 : 0,
        discountPercent: 0,
        subtotal: lineSubtotal,
        vatAmount: lineVat,
        total: item.lineTotal,
      };
    });

    const newInvoice: Invoice = {
      id: `inv_pos_${Date.now()}`,
      invoiceNumber: invNumber,
      issueDate: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      date: new Date().toISOString().split('T')[0],
      customerId: data.customerId || 'cust_walk_in',
      customerName: invoiceCustomer,
      customerTradingName: invoiceCustomer,
      deliveryAddress: 'POS Retail Counter - Over the Counter Sale',
      customerVat: '',
      items: invoiceItems,
      subtotal: data.subtotal,
      vatTotal: data.vat,
      discountTotal: data.discountTotal || 0,
      grandTotal: data.total,
      amountPaid: data.paymentMethod === 'ON_ACCOUNT' ? 0 : data.total,
      balanceDue: data.paymentMethod === 'ON_ACCOUNT' ? data.total : 0,
      status: data.paymentMethod === 'ON_ACCOUNT' ? 'Sent' : 'Paid',
      notes: `POS Counter Receipt: ${receiptNumber} (${data.paymentMethod})`,
      createdAt: new Date().toISOString(),
      createdBy: currentUser?.name || 'POS Cashier',
    };

    const newTx: POSTransaction = {
      ...data,
      id: `pos_tx_${Date.now()}`,
      receiptNumber,
      invoiceId: newInvoice.id,
      createdAt: new Date().toISOString(),
    };

    const nextTxs = [newTx, ...posTransactions];
    const nextInvoices = [newInvoice, ...invoices];

    let nextSessions = posSessions;
    if (activePOSSession) {
      const updatedSession: POSSession = {
        ...activePOSSession,
        transactionCount: activePOSSession.transactionCount + 1,
        totalSales: activePOSSession.totalSales + data.total,
        cashSales: data.paymentMethod === 'CASH' ? activePOSSession.cashSales + data.total : activePOSSession.cashSales,
        cardSales: data.paymentMethod === 'CARD' ? activePOSSession.cardSales + data.total : activePOSSession.cardSales,
        eftSales: data.paymentMethod === 'EFT' ? activePOSSession.eftSales + data.total : activePOSSession.eftSales,
      };
      nextSessions = posSessions.map((s) => (s.id === updatedSession.id ? updatedSession : s));
      setPosSessions(nextSessions);
    }

    let updatedProducts = [...products];
    for (const item of data.items) {
      const pIdx = updatedProducts.findIndex((p) => p.id === item.productId || p.sku === item.sku);
      if (pIdx >= 0) {
        const prod = updatedProducts[pIdx];
        const newStock = Math.max(0, (prod.stockOnHand || 0) - item.quantity);
        updatedProducts[pIdx] = { ...prod, stockOnHand: newStock };
      }
    }

    setPosTransactions(nextTxs);
    setInvoices(nextInvoices);
    setProducts(updatedProducts);

    const payload = {
      posTransactions: nextTxs,
      posSessions: nextSessions,
      invoices: nextInvoices,
      products: updatedProducts,
    };
    persistToLocal(payload);
    await syncToCloud(payload);
    return newTx;
  };

  const refundPOSTransaction = async (id: string, reason?: string): Promise<void> => {
    const tx = posTransactionsRef.current.find((t) => t.id === id);
    if (!tx || tx.status === 'REFUNDED') return;

    const settlementMethod: CreditNoteSettlementMethod =
      tx.paymentMethod === 'CASH'
        ? 'Cash Refund'
        : tx.paymentMethod === 'CARD'
        ? 'Card Refund'
        : tx.paymentMethod === 'EFT'
        ? 'Bank Transfer / EFT Refund'
        : tx.paymentMethod === 'ON_ACCOUNT'
        ? 'Apply to Invoice Balance'
        : 'Cash Refund';

    const vatRate = company.vatRate || 0;
    await createCreditNote({
      sourceType: 'POS_RECEIPT',
      customerId: tx.customerId || 'cust_walk_in',
      customerName: tx.customerName || 'Walk-in Retail Customer',
      customerTradingName: tx.customerName || 'Walk-in Retail Customer',
      branchName: tx.branch || 'POS Retail Counter',
      invoiceId: tx.invoiceId,
      posTransactionId: tx.id,
      posReceiptNumber: tx.receiptNumber,
      items: (tx.items || []).map((it) => ({
        productId: it.productId,
        sku: it.sku,
        description: it.productName,
        packSize: it.packSize || 'Unit',
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        vatRate: it.vatApplicable === false ? 0 : vatRate,
      })),
      reason: 'POS Return',
      settlementMethod,
      refundReference: tx.receiptNumber,
      restockItems: true,
      notes: reason || `POS Counter Refund for receipt ${tx.receiptNumber}`,
    });
  };

  // ------------------------------------------------------------------
  // Factory Production Lines & Bakery Runs
  // ------------------------------------------------------------------
  const addProductionLine = async (data: Partial<ProductionLine>): Promise<ProductionLine> => {
    const seq = productionLines.length + 1;
    const newLine: ProductionLine = {
      id: `line_${Date.now()}`,
      code: data.code || `LINE-${String(seq).padStart(2, '0')}`,
      name: data.name || `Production Line ${seq}`,
      section: data.section || 'Extrusion & Sheeting',
      status: data.status || 'IDLE',
      supervisor: data.supervisor || currentUser?.name || 'Floor Supervisor',
      capacityPerHour: data.capacityPerHour || '1,000 units/hr',
      targetProductSku: data.targetProductSku || products[0]?.sku || '',
    };
    const nextLines = [...productionLines, newLine];
    setProductionLines(nextLines);
    persistToLocal({ productionLines: nextLines });
    await syncToCloud({ productionLines: nextLines });
    return newLine;
  };

  const updateProductionLineStatus = async (
    id: string,
    status: ProductionLine['status']
  ): Promise<void> => {
    const nextLines = productionLines.map((l) => (l.id === id ? { ...l, status } : l));
    setProductionLines(nextLines);
    persistToLocal({ productionLines: nextLines });
    await syncToCloud({ productionLines: nextLines });
  };

  const createProductionBatch = async (data: Partial<ProductionBatch>): Promise<ProductionBatch> => {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const seq = productionBatches.length + 1;
    const batchNumber = data.batchNumber || `BATCH-${dateStr}-${String(seq).padStart(3, '0')}`;
    const defaultProduct = products[0];
    const defaultLine = productionLines[0];

    const newBatch: ProductionBatch = {
      id: `batch_${Date.now()}`,
      batchNumber,
      lineId: data.lineId || defaultLine?.id || 'line_main',
      lineName: data.lineName || defaultLine?.name || 'Main Bakery Floor',
      targetProductId: data.targetProductId || defaultProduct?.id || '',
      targetProductName: data.targetProductName || defaultProduct?.name || 'Bakery Product',
      targetSku: data.targetSku || defaultProduct?.sku || '',
      plannedQuantity: data.plannedQuantity || 100,
      actualYield: data.actualYield || 0,
      rejectedQuantity: data.rejectedQuantity || 0,
      status: data.status || 'PLANNED',
      ingredients: data.ingredients || [],
      qc: data.qc || {
        visualAppearance: 'Pass',
        thicknessMm: 0.8,
        targetWeightGrams: 200,
        actualSampleWeightGrams: 200,
        moisturePercent: 12,
        metalDetectorChecked: true,
        sealIntegrityChecked: true,
        inspectorName: currentUser?.name || 'QC Officer',
      },
      operatorName: data.operatorName || currentUser?.name || 'Operator',
      supervisorName: data.supervisorName || currentUser?.name || 'Production Supervisor',
      startTime: data.startTime || new Date().toISOString(),
      expiryDate: data.expiryDate || new Date(Date.now() + 86400000 * 60).toISOString().split('T')[0],
      lotCode: data.lotCode || `LOT-${dateStr}-${String(seq).padStart(2, '0')}`,
      notes: data.notes || '',
      stockUpdated: false,
      createdAt: new Date().toISOString(),
    };

    const nextBatches = [newBatch, ...productionBatches];
    setProductionBatches(nextBatches);
    persistToLocal({ productionBatches: nextBatches });
    await syncToCloud({ productionBatches: nextBatches });
    return newBatch;
  };

  const updateProductionBatchStatus = async (
    batchId: string,
    status: ProductionBatch['status'],
    updates?: Partial<ProductionBatch>
  ): Promise<void> => {
    const nextBatches = productionBatches.map((b) =>
      b.id === batchId ? { ...b, status, ...(updates || {}) } : b
    );
    setProductionBatches(nextBatches);
    persistToLocal({ productionBatches: nextBatches });
    await syncToCloud({ productionBatches: nextBatches });
  };

  const completeProductionBatch = async (
    batchId: string,
    actualYield: number,
    rejectedQuantity: number,
    qcNotes?: string
  ): Promise<void> => {
    const target = productionBatches.find((b) => b.id === batchId);
    if (!target) return;

    const updatedBatch: ProductionBatch = {
      ...target,
      status: 'COMPLETED',
      actualYield,
      rejectedQuantity,
      stockUpdated: true,
      endTime: new Date().toISOString(),
      qc: {
        ...target.qc,
        notes: qcNotes || target.qc.notes,
        inspectorName: target.qc.inspectorName || currentUser?.name || 'QC Lead',
      },
    };

    const nextBatches = productionBatches.map((b) => (b.id === batchId ? updatedBatch : b));
    setProductionBatches(nextBatches);

    const updatedProducts = products.map((p) => {
      if (p.id === target.targetProductId || p.sku === target.targetSku) {
        return { ...p, stockOnHand: (p.stockOnHand || 0) + actualYield };
      }
      return p;
    });
    setProducts(updatedProducts);

    const matchedProd = products.find(
      (p) => p.id === target.targetProductId || p.sku === target.targetSku
    );
    const newMovement: StockMovement = {
      id: `sm_${Date.now()}`,
      movementNumber: `SM-PROD-${Date.now().toString().slice(-4)}`,
      timestamp: new Date().toISOString(),
      type: 'STOCK_IN',
      barcode: matchedProd?.barcode || target.lotCode || target.targetSku || '',
      sku: target.targetSku,
      productName: target.targetProductName,
      category: matchedProd?.category || 'Production Output',
      quantity: actualYield,
      unit: 'packs',
      sourceBranch: `Production (${target.lineName})`,
      destinationBranch: 'Main Bakery Warehouse',
      batchNumber: target.batchNumber,
      reason: `Completed Production Run (${actualYield} packs produced, ${rejectedQuantity} scrap)`,
      recordedBy: currentUser?.name || 'Production Supervisor',
      isSouthAfricanBarcode: Boolean(matchedProd?.barcode && (matchedProd.barcode.startsWith('600') || matchedProd.barcode.startsWith('601'))),
    };
    const nextMovements = [newMovement, ...stockMovements];
    setStockMovements(nextMovements);

    const payload = {
      productionBatches: nextBatches,
      products: updatedProducts,
      stockMovements: nextMovements,
    };
    persistToLocal(payload);
    await syncToCloud(payload);
  };

  const deleteProductionBatch = async (batchId: string): Promise<void> => {
    const nextBatches = productionBatches.filter((b) => b.id !== batchId);
    setProductionBatches(nextBatches);
    persistToLocal({ productionBatches: nextBatches });
    await syncToCloud({ productionBatches: nextBatches });
  };

  // Admin Live News Bulletin CRUD
  const addLiveNewsItem = async (data: {
    title: string;
    message: string;
    category: LiveNewsCategory;
    priority: 'normal' | 'urgent';
    targetModuleId?: string;
    targetSubcategoryId?: string;
  }): Promise<AdminLiveNewsItem> => {
    const item: AdminLiveNewsItem = {
      id: `news_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: data.title.trim(),
      message: data.message.trim(),
      category: data.category,
      priority: data.priority,
      active: true,
      targetModuleId: data.targetModuleId || undefined,
      targetSubcategoryId: data.targetSubcategoryId || undefined,
      createdBy: currentUser?.name || 'Admin',
      createdAt: new Date().toISOString(),
    };
    const nextNews = [item, ...liveNewsRef.current];
    liveNewsRef.current = nextNews;
    setLiveNews(nextNews);
    persistToLocal({ liveNews: nextNews });
    await syncToCloud({ liveNews: nextNews });
    return item;
  };

  const toggleLiveNewsItem = async (id: string): Promise<void> => {
    const nextNews = liveNewsRef.current.map((n) =>
      n.id === id ? { ...n, active: !n.active } : n
    );
    liveNewsRef.current = nextNews;
    setLiveNews(nextNews);
    persistToLocal({ liveNews: nextNews });
    await syncToCloud({ liveNews: nextNews });
  };

  const deleteLiveNewsItem = async (id: string): Promise<void> => {
    const nextNews = liveNewsRef.current.filter((n) => n.id !== id);
    liveNewsRef.current = nextNews;
    setLiveNews(nextNews);
    persistToLocal({ liveNews: nextNews });
    await syncToCloud({ liveNews: nextNews });
  };

  return (
    <ERPContext.Provider
      value={{
        currentUser,
        setCurrentUser,
        login,
        logout,
        users,
        company,
        merchantSettings,
        updateMerchantSettings,
        businessSettings,
        updateBusinessSettings,
        getNextInvoiceNumber,
        customers,
        products,
        invoices,
        deliveryNotes,
        quotations,
        payments,
        creditNotes,
        enquiries,
        merchantOrders,
        createMerchantOrder,
        updateMerchantOrderStatus,
        deleteMerchantOrder,
        convertOrderToInvoice,
        merchantReports,
        saveMerchantReport,
        deleteMerchantReport,
        showcaseProducts,
        addShowcaseProduct,
        updateShowcaseProduct,
        removeShowcaseProduct,
        toggleShowcaseProductActive,
        posTransactions,
        posSessions,
        activePOSSession,
        openPOSSession,
        closePOSSession,
        createPOSTransaction,
        refundPOSTransaction,
        productionLines,
        productionBatches,
        addProductionLine,
        updateProductionLineStatus,
        createProductionBatch,
        updateProductionBatchStatus,
        completeProductionBatch,
        deleteProductionBatch,
        leads,
        communications,
        staff,
        payrollPayouts,
        attendanceRecords,
        createStaffMember,
        updateStaffMember,
        deleteStaffMember,
        createPayrollPayout,
        updatePayrollPayout,
        deletePayrollPayout,
        recordWorkerClockAction,
        adminManualClockOut,
        deleteAttendanceRecord,
        refreshAttendanceFromServer,
        stockPurchases,
        stockItemStatuses,
        stockMovements,
        createStockPurchase,
        deleteStockPurchase,
        createStockItemStatus,
        updateStockItemStatus,
        deleteStockItemStatus,
        markStockAsFinished,
        setStockQuantity,
        recordStockMovement,
        deleteStockMovement,
        journalEntries,
        createJournalEntry,
        deleteJournalEntry,
        loginLogs,
        recordLoginLog,
        resetUserPassword,
        isLocked,
        lockApp,
        unlockApp,
        syncStatus,
        lastSynced,
        cloudSyncError,
        pendingRetryCount,
        retryCloudSync,
        dismissCloudSyncError,
        refreshData,
        createUser,
        updateUser,
        deleteUser,
        loginWithBiometric,
        enableUserTotp,
        disableUserTotp,
        registerUserBiometric,
        removeUserBiometric,
        updateCompany,
        createCustomer,
        updateCustomer,
        deleteCustomer,
        createProduct,
        bulkCreateProducts,
        updateProduct,
        deleteProduct,
        toggleProductShowcase,
        categories,
        createCategory,
        deleteCategory,
        createInvoice,
        updateInvoice,
        cloneInvoice,
        generateDeliveryNoteFromInvoice,
        deleteInvoice,
        createDeliveryNote,
        updateDeliveryNote,
        savePOD,
        deleteDeliveryNote,
        createQuotation,
        updateQuotation,
        convertQuotation,
        deleteQuotation,
        merchantPaymentSubmissions,
        recordPayment,
        deletePayment,
        submitMerchantPayment,
        approveMerchantPaymentSubmission,
        rejectMerchantPaymentSubmission,
        createCreditNote,
        voidCreditNote,
        deleteCreditNote,
        createEnquiry,
        updateEnquiryStatus,
        updateEnquiryNotes,
        deleteEnquiry,
        createLead,
        updateLead,
        deleteLead,
        addCommunication,
        liveNews,
        addLiveNewsItem,
        toggleLiveNewsItem,
        deleteLiveNewsItem,
        purgeMockData,
        restoreBackup,
      }}
    >
      {children}
    </ERPContext.Provider>
  );
};

export const useERP = () => {
  const context = useContext(ERPContext);
  if (!context) {
    throw new Error('useERP must be used within an ERPProvider');
  }
  return context;
};
