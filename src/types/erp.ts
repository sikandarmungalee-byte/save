export type UserRole = 'super_admin' | 'accountant' | 'sales' | 'logistics' | 'auditor' | 'merchant';

export type MerchantAccessLevel = 'ceo' | 'staff';

export interface UserPermissions {
  manageUsers: boolean;
  invoices: boolean;
  creditNotes?: boolean;
  deliveryNotes: boolean;
  quotations: boolean;
  payments: boolean;
  customers: boolean;
  catalog: boolean;
  stock?: boolean;
  barcodeScanner?: boolean;
  merchantOrders?: boolean;
  websiteShowcase?: boolean;
  payroll?: boolean;
  attendance?: boolean;
  accounting?: boolean;
  merchants?: boolean;
  pos?: boolean;
  productionLine?: boolean;
  merchantControls?: boolean;
  paymentApprovals?: boolean;
  priceLists?: boolean;
  enquiries?: boolean;
  reports: boolean;
  crmLeads: boolean;
  databaseExplorer: boolean;
  companySettings: boolean;
}

export interface AdminBiometricCredential {
  id: string; // Base64URL WebAuthn credential ID
  label: string; // Friendly device label e.g. "iPhone / Face ID"
  rpId: string; // Relying party hostname where it was registered
  createdAt: string;
  lastUsedAt?: string;
}

export interface UserLoginLog {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  action:
    | 'LOGIN'
    | 'LOGOUT'
    | 'PASSWORD_RESET'
    | 'USER_CREATED'
    | 'USER_UPDATED'
    | 'PERMISSION_CHANGE'
    | 'TOTP_ENABLED'
    | 'TOTP_DISABLED'
    | 'TOTP_FAILED'
    | 'BIOMETRIC_ENABLED'
    | 'BIOMETRIC_REMOVED';
  status: 'SUCCESS' | 'FAILED';
  timestamp: string;
  ipAddress?: string;
  device?: string;
  details?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  username?: string;
  password?: string;
  role: UserRole;
  merchantAccessLevel?: MerchantAccessLevel; // 'ceo' = full merchant portal; 'staff' = ordering & order tracking only
  linkedCeoUserId?: string; // Optional link from Staff ordering login to parent CEO merchant login
  permissions: UserPermissions;
  status: 'active' | 'inactive';
  branch?: string;
  merchantStoreName?: string;
  merchantPhone?: string;
  phone?: string;
  merchantAddress?: string;
  deliveryAddress?: string;
  customerId?: string; // Linked Customer ID from Customers directory
  customerName?: string; // Linked Customer Registered Name
  bypassLoginHours?: boolean; // Exempt merchant from portal login window schedule
  allowedLoginStart?: string; // Optional custom start time "HH:MM"
  allowedLoginEnd?: string;   // Optional custom end time "HH:MM"
  customMoqUnits?: number;    // Optional per-merchant total minimum order quantity (packs/units)
  customMinOrderValue?: number; // Optional per-merchant minimum order amount (R)
  outstandingOrderBlockLimit?: number; // Optional per-merchant unpaid invoice limit (R); ordering is blocked when outstanding >= this amount until settled
  paymentTermsDays?: number | null; // Optional per-merchant invoice payment due terms in days (null or 0 = None / no due date)
  specialRates?: Record<string, number>; // Custom per-product (or productId___sizeId) unit prices for this merchant
  specialDiscountPercent?: number; // Optional blanket % discount when no per-product override is set
  totpEnabled?: boolean; // Google Authenticator 2-Step Verification active
  totpSecret?: string; // Base32 TOTP shared secret (admin/internal staff accounts only)
  totpEnrolledAt?: string; // ISO timestamp when Google Authenticator was activated
  totpBackupCodeHashes?: string[]; // SHA-256 hex hashes of single-use recovery codes
  biometricCredentials?: AdminBiometricCredential[]; // Registered WebAuthn Face ID / Touch ID / Fingerprint credentials
  avatar?: string;
  createdAt: string;
  lastLogin?: string;
}

export interface BusinessSettings {
  businessName: string;
  tagline: string;
  logo: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  vatNumber: string;
  registrationNumber: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  branchCode: string;
  currency: string;
  paymentTerms: string;
  invoicePrefix: string;
  footerText: string;
  swiftCode?: string;
  vatRate?: number;
  pinCode?: string;
}

export interface CompanySettings {
  companyName: string;
  tradingName: string;
  registrationNumber: string;
  vatNumber: string;
  address: string;
  phone: string;
  email: string;
  currency: string;
  vatRate: number;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  branchCode: string;
  swiftCode: string;
  defaultPaymentTerms: string;
  pinCode: string;
  logoUrl?: string;
  website?: string;
  invoicePrefix?: string;
  footerText?: string;
  priceListNotes?: {
    standard?: string[];
    retail?: string[];
    combined?: string[];
    special?: string[];
  };
}

export interface InvoiceCustomerData {
  id?: string;
  customerId?: string;
  name: string;
  company?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  branchId?: string;
  branchName?: string;
  merchantId?: string;
  merchantName?: string;
  vatNumber?: string;
}

export interface CustomerBranch {
  id: string;
  branchName: string;
  companyName?: string; // Company / Legal entity name for this branch
  tradingName?: string;
  vatNumber?: string;
  registrationNumber?: string;
  billingAddress?: string;
  deliveryAddress: string;
  contactPerson: string;
  phone: string;
  email: string;
  notes?: string;
}

export interface CustomerDocument {
  id: string;
  name: string;
  type: 'VAT Certificate' | 'Credit Application' | 'Tax Clearance' | 'Signed SLA / Contract' | 'B-BBEE Certificate' | 'Other';
  uploadDate: string;
  fileSize: string;
  fileData?: string; // base64 or mock preview
}

export interface Customer {
  id: string;
  registeredName: string;
  tradingName: string;
  accountCode: string;
  registrationNumber: string;
  vatNumber: string;
  primaryEmail: string;
  primaryPhone: string;
  primaryContact: string;
  creditLimit: number;
  paymentTermsDays: number;
  branches: CustomerBranch[];
  documents: CustomerDocument[];
  specialRates?: Record<string, number>; // Custom per-product (or productId___sizeId) unit prices for merchant ordering
  specialDiscountPercent?: number; // Optional blanket % discount on standard catalog prices
  notes?: string;
  createdAt: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  packSize: string; // e.g. "Pack of 6", "Pack of 12", "Single / Each", "Crate of 24"
  physicalSize: string; // e.g. "Standard 20cm", "Large 30cm", "Cocktail / Bite Size", "500g Loaf"
  unitPrice: number; // Wholesale selling price
  retailPrice?: number; // Normal retail selling price
  costPrice: number;
  vatApplicable: boolean;
  stockOnHand: number;
  barcode?: string; // South African EAN-13 (prefix 600/601) or SKU
  showcase?: boolean; // Featured on public showcase website
  description?: string; // Showcase display description
  badge?: string; // Highlight badge (e.g. "Best Seller", "Signature")
  packagingType?: 'dozen' | 'pack' | 'carton';
  moq?: number; // Minimum Order Quantity (units/packs per order for wholesale portal)
  sizes?: ProductSizeOption[];
}

export interface ProductSizeOption {
  id: string;
  name: string; // e.g. "Standard Restaurant (20cm × 20cm)"
  shortName: string; // e.g. "Standard (20cm)"
  dimensions: string; // e.g. "20cm × 20cm"
  packSpec: string; // e.g. "30 Sheets / 200g"
  price: number; // Wholesale price e.g. 42.50
  retailPrice?: number; // Optional normal retail price for this size
  badge?: string; // e.g. "Popular", "Best Value", "Bulk"
  isDefault?: boolean;
}

export interface LineItem {
  id: string;
  productId?: string;
  sku: string;
  description: string;
  packSize: string;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  discountPercent: number;
  subtotal: number;
  vatAmount: number;
  total: number;
}

export type InvoiceStatus = 'Draft' | 'Sent' | 'Partial' | 'Paid' | 'Overdue';

export interface Invoice {
  id: string;
  invoiceNumber: string;
  date?: string; // alias for issueDate
  issueDate: string;
  dueDate: string;
  customerId: string;
  customerName: string;
  customerTradingName: string;
  customer?: InvoiceCustomerData;
  contactPerson?: string;
  customerPhone?: string;
  customerEmail?: string;
  branchId?: string;
  branchName?: string;
  branch?: string;
  merchantId?: string;
  merchantName?: string;
  merchantEmail?: string;
  deliveryAddress: string;
  customerVat: string;
  items: LineItem[];
  subtotal: number;
  discount?: number;
  vatRate?: number;
  vatTotal: number;
  discountTotal: number;
  grandTotal: number;
  amountPaid: number;
  creditApplied?: number;
  creditNoteNumbers?: string[];
  balanceDue: number;
  status: InvoiceStatus;
  notes: string;
  paymentReference?: string;
  autoGenerateDeliveryNote?: boolean;
  linkedDeliveryNoteId?: string;
  linkedQuotationId?: string;
  createdAt: string;
  createdBy: string;
}

export type DeliveryStatus = 'Draft' | 'In Transit' | 'Delivered';

export interface DeliveryNoteItem {
  id: string;
  sku: string;
  description: string;
  packSize: string;
  quantityOrdered: number;
  quantityDelivered: number;
}

export interface DeliveryNote {
  id: string;
  deliveryNoteNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  branchId?: string;
  branchName: string;
  merchantId?: string;
  merchantName?: string;
  merchantEmail?: string;
  deliveryAddress: string;
  recipientName: string;
  recipientPhone: string;
  driverName: string;
  vehicleReg: string;
  dispatchDate: string;
  deliveryDate?: string;
  specialInstructions: string;
  items: DeliveryNoteItem[];
  status: DeliveryStatus;
  podSignature?: string; // Base64 data URL
  podReceivedBy?: string;
  podReceivedAt?: string;
  notes?: string;
  createdAt: string;
}

export type QuotationStatus = 'Draft' | 'Sent' | 'Accepted' | 'Declined' | 'Converted';

export interface Quotation {
  id: string;
  quoteNumber: string;
  customerId: string;
  customerName: string;
  customerTradingName: string;
  branchId?: string;
  branchName?: string;
  issueDate: string;
  expiryDate: string;
  items: LineItem[];
  subtotal: number;
  vatTotal: number;
  discountTotal: number;
  grandTotal: number;
  status: QuotationStatus;
  terms: string;
  convertedInvoiceId?: string;
  convertedDeliveryNoteId?: string;
  createdAt: string;
}

export type PaymentMethod = 'Bank Transfer / EFT' | 'Cash' | 'Credit/Debit Card' | 'Cheque';

export interface Payment {
  id: string;
  paymentNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  paymentDate: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string;
  notes: string;
  recordedBy: string;
  createdAt: string;
}

export type MerchantPaymentSubmissionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface MerchantPaymentSubmission {
  id: string;
  submissionNumber: string;
  merchantId: string;
  merchantName: string;
  merchantStoreName: string;
  merchantEmail?: string;
  customerId?: string;
  customerName: string;
  branch?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  invoiceTotalSnapshot?: number;
  invoiceBalanceSnapshot?: number;
  paymentType: 'FULL' | 'PARTIAL' | 'ON_ACCOUNT';
  amount: number;
  approvedAmount?: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string;
  notes?: string;
  hasProof: boolean;
  proofFileName?: string;
  proofMimeType?: string;
  proofSizeBytes?: number;
  status: MerchantPaymentSubmissionStatus;
  submittedBy: string;
  submittedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  linkedPaymentId?: string;
  linkedPaymentNumber?: string;
}

export type CreditNoteType = 'CREDIT_NOTE' | 'REFUND';

export type CreditNoteSourceType = 'INVOICE' | 'MERCHANT_ORDER' | 'POS_RECEIPT' | 'STANDALONE';

export type CreditNoteReason =
  | 'Returned Goods'
  | 'Damaged / Spoiled'
  | 'Pricing Error'
  | 'Short Delivery'
  | 'Order Cancellation'
  | 'Goodwill Discount'
  | 'POS Return'
  | 'Other';

export type CreditNoteSettlementMethod =
  | 'Apply to Invoice Balance'
  | 'Account Credit'
  | 'Bank Transfer / EFT Refund'
  | 'Cash Refund'
  | 'Card Refund';

export type CreditNoteStatus = 'Issued' | 'Applied' | 'Refunded' | 'Voided';

export interface CreditNoteItem {
  id: string;
  productId?: string;
  sku: string;
  description: string;
  packSize: string;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  subtotal: number;
  vatAmount: number;
  total: number;
}

export interface CreditNote {
  id: string;
  creditNoteNumber: string;
  type: CreditNoteType;
  sourceType: CreditNoteSourceType;
  issueDate: string;
  customerId: string;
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
  items: CreditNoteItem[];
  subtotal: number;
  vatTotal: number;
  grandTotal: number;
  reason: CreditNoteReason;
  settlementMethod: CreditNoteSettlementMethod;
  refundReference?: string;
  restockItems: boolean;
  restocked: boolean;
  journalEntryId?: string;
  stockMovementIds?: string[];
  status: CreditNoteStatus;
  notes?: string;
  originalInvoiceSnapshot?: Invoice;
  updatedInvoiceSnapshot?: Invoice;
  createdBy: string;
  createdAt: string;
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

export type LeadStage = 'New' | 'Contacted' | 'Qualified' | 'Proposal' | 'Won' | 'Lost';

export interface Lead {
  id: string;
  title: string;
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  stage: LeadStage;
  estimatedValue: number;
  probability: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CommunicationLog {
  id: string;
  targetType: 'customer' | 'lead';
  targetId: string;
  targetName: string;
  type: 'Email' | 'Phone Call' | 'Meeting' | 'Document Dispatch';
  subject: string;
  content: string;
  direction: 'Inbound' | 'Outbound';
  date: string;
  author: string;
}

// ------------------------------------------------------------------
// Staff & Payroll / Overtime Types
// ------------------------------------------------------------------
export interface StaffMember {
  id: string;
  employeeCode: string;
  name: string;
  idNumber?: string;
  role: string;
  department?: string;
  phone: string;
  email?: string;
  employmentType: 'Full-time' | 'Hourly / Part-time' | 'Contract';
  basicSalary: number;
  hourlyRate: number;
  overtimeHourlyRate: number;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  branchCode: string;
  startDate: string;
  status: 'Active' | 'On Leave' | 'Terminated';
  notes?: string;
}

export interface PayrollPayout {
  id: string;
  payoutNumber: string;
  staffId: string;
  staffName: string;
  role: string;
  month: string; // e.g. "2026-10"
  basicSalary: number;
  overtimeHours: number;
  overtimeRate: number;
  overtimePay: number;
  bonusAmount: number;
  deductions: number;
  netPayout: number;
  paymentDate: string;
  paymentMethod: 'EFT / Bank Transfer' | 'Cash' | 'Cheque';
  status: 'Paid' | 'Pending' | 'Approved';
  reference: string;
  notes?: string;
  createdAt: string;
}

export type AttendanceStatus = 'CLOCKED_IN' | 'COMPLETED';

export interface AttendanceRecord {
  id: string;
  staffId: string;
  employeeCode: string;
  staffName: string;
  role: string;
  department: string;
  saDate: string; // South African YYYY-MM-DD (Africa/Johannesburg)
  saMonth: string; // South African YYYY-MM
  clockInIso: string;
  clockInSaTime: string; // HH:MM:SS SAST
  clockInSaDateDisplay: string; // e.g. "21 Dec 2026"
  clockOutIso?: string;
  clockOutSaTime?: string; // HH:MM:SS SAST
  clockOutSaDateDisplay?: string;
  durationMinutes?: number;
  regularMinutes?: number;
  overtimeMinutes?: number;
  status: AttendanceStatus;
  source: 'QR_CLOCK_IN' | 'QR_CLOCK_OUT' | 'ADMIN_MANUAL';
  clockInNote?: string;
  clockOutNote?: string;
  deviceInfo?: string;
  createdAt: string;
  updatedAt: string;
}

// ------------------------------------------------------------------
// Stock Purchases, Slips & Inventory Status
// ------------------------------------------------------------------
export interface StockPurchaseItem {
  id: string;
  itemName: string;
  category: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalCost: number;
}

export interface StockPurchase {
  id: string;
  purchaseNumber: string;
  supplierName: string;
  supplierInvoiceNumber?: string;
  purchaseDate: string;
  branchName: string;
  items: StockPurchaseItem[];
  totalAmount: number;
  paymentMethod: 'EFT' | 'Cash' | 'Credit Card' | 'Supplier Account';
  slipImageUrl?: string; // base64 or URL
  notes?: string;
  recordedBy: string;
  createdAt: string;
}

export interface StockItemStatus {
  id: string;
  sku?: string;
  barcode?: string; // South African EAN-13 (prefix 600/601) or SKU
  name: string;
  category: string;
  branchName: string;
  quantityOnHand: number;
  unit: string;
  isFinished: boolean; // Manual finish flag
  lastFinishedAt?: string;
  lastPurchasedAt?: string;
  minThreshold?: number;
  notes?: string;
  updatedAt: string;
}

// ------------------------------------------------------------------
// Stock Movement & Barcode Scanning Types
// ------------------------------------------------------------------
export type StockMovementType =
  | 'STOCK_IN'       // Received from supplier or production run
  | 'STOCK_OUT'      // Sold, consumed, or dispatched
  | 'TRANSFER'       // Inter-branch movement (e.g. Main Bakery -> Sandton)
  | 'WASTAGE'        // Spoiled, damaged, or expired batch write-off
  | 'ADJUSTMENT'     // Audit count reconciliation
  | 'RETURN';        // Customer or supplier return

export interface StockMovement {
  id: string;
  movementNumber: string; // e.g. "SM-2026-0001"
  timestamp: string;      // ISO datetime
  type: StockMovementType;
  productId?: string;
  stockItemId?: string;
  barcode: string;        // Scanned barcode e.g. 6009800123014
  sku?: string;
  productName: string;
  category?: string;
  quantity: number;
  unit: string;
  sourceBranch?: string;       // e.g. "Main Bakery"
  destinationBranch?: string;  // e.g. "Sandton Branch"
  batchNumber?: string;
  reason?: string;
  notes?: string;
  recordedBy: string;          // User name or email
  costValue?: number;
  isSouthAfricanBarcode?: boolean;
}

export interface JournalEntryLine {
  id: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface JournalEntry {
  id: string;
  entryNumber: string;
  date: string;
  reference: string;
  description: string;
  lines: JournalEntryLine[];
  totalDebit: number;
  totalCredit: number;
  postedBy: string;
  createdAt: string;
}

export type SupplyFormatOption = 'Fresh' | 'Frozen (Retail Distribution)';

export interface MerchantOrderItem {
  productId: string;
  productName: string;
  packSize: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  supplyFormat?: SupplyFormatOption;
  notes?: string;
}

export interface MerchantOrder {
  id: string;
  orderNumber: string;
  merchantId: string;
  merchantName: string;
  merchantStoreName?: string;
  merchantEmail: string;
  merchantPhone: string;
  branch: string;
  deliveryAddress?: string;
  requestedDeliveryDate: string;
  status: 'PENDING' | 'ACCEPTED' | 'PREPARING' | 'DISPATCHED' | 'DELIVERED' | 'CANCELLED';
  distributionMode?: 'Fresh' | 'Frozen (Retail Distribution)' | 'Mixed';
  items: MerchantOrderItem[];
  subtotal: number;
  vat: number;
  total: number;
  specialInstructions?: string;
  createdAt: string;
  updatedAt: string;
  invoiceId?: string;
}

// ----------------------------------------------------
// Merchant Reports & Historical Statements
// ----------------------------------------------------
export type MerchantReportPeriod = 'WEEKLY' | 'MONTHLY' | '3_MONTHS' | '6_MONTHS' | 'YEARLY' | 'CUSTOM';

export interface MerchantReportProductSummary {
  productId: string;
  productName: string;
  packSize: string;
  totalQuantity: number;
  unitPrice: number;
  totalSpend: number;
}

export interface MerchantReport {
  id: string;
  reportNumber: string;
  merchantId: string;
  merchantName: string;
  merchantStoreName: string;
  merchantEmail?: string;
  merchantPhone?: string;
  branch: string;
  deliveryAddress?: string;
  period: MerchantReportPeriod;
  periodLabel: string;
  startDate: string;
  endDate: string;
  generatedAt: string;
  // Summary Metrics
  totalOrderSpend: number;
  totalInvoiced: number;
  totalPaid: number;
  balanceDue: number;
  ordersCount: number;
  totalPacksOrdered: number;
  deliveredOrdersCount: number;
  pendingOrdersCount: number;
  fulfillmentRate: number; // e.g. 98.5%
  avgOrderValue: number;
  // Detail collections
  orders: MerchantOrder[];
  invoices: Invoice[];
  productSummaries: MerchantReportProductSummary[];
  notes?: string;
}

// ----------------------------------------------------
// POS (Point of Sale) Interfaces
// ----------------------------------------------------
export interface POSCartItem {
  productId: string;
  productName: string;
  sku: string;
  barcode?: string;
  category: string;
  packSize?: string;
  unitPrice: number;
  quantity: number;
  discountPercent: number;
  vatApplicable?: boolean;
  lineTotal: number;
}

export interface POSSession {
  id: string;
  sessionNumber: string;
  cashierId: string;
  cashierName: string;
  branch: string;
  openedAt: string;
  closedAt?: string;
  openingFloat: number;
  closingFloat?: number;
  cashSales: number;
  cardSales: number;
  eftSales: number;
  totalSales: number;
  transactionCount: number;
  status: 'OPEN' | 'CLOSED';
  notes?: string;
}

export interface POSTransaction {
  id: string;
  receiptNumber: string;
  sessionId?: string;
  cashierId: string;
  cashierName: string;
  branch: string;
  customerId?: string;
  customerName?: string;
  items: POSCartItem[];
  subtotal: number;
  discountTotal: number;
  vat: number;
  total: number;
  paymentMethod: 'CASH' | 'CARD' | 'EFT' | 'SPLIT' | 'ON_ACCOUNT';
  amountTendered: number;
  changeDue: number;
  cardReference?: string;
  notes?: string;
  invoiceId?: string;
  status: 'COMPLETED' | 'REFUNDED' | 'VOIDED';
  createdAt: string;
}

// ----------------------------------------------------
// Factory Production Line Interfaces
// ----------------------------------------------------
export interface ProductionLine {
  id: string;
  code: string;
  name: string;
  section: 'Extrusion & Sheeting' | 'Lamination' | 'Folding & Shaping' | 'Baking & Griddling' | 'Packaging & Dispatch';
  status: 'RUNNING' | 'IDLE' | 'MAINTENANCE' | 'CLEANING';
  supervisor: string;
  capacityPerHour: string;
  targetProductSku?: string;
}

export interface ProductionIngredientUsage {
  ingredientId: string;
  ingredientName: string;
  sku: string;
  quantityUsed: number;
  unit: string;
  costPerUnit: number;
}

export interface ProductionQualityCheck {
  visualAppearance: 'Pass' | 'Fail' | 'Marginal';
  thicknessMm: number;
  targetWeightGrams: number;
  actualSampleWeightGrams: number;
  moisturePercent: number;
  metalDetectorChecked: boolean;
  sealIntegrityChecked: boolean;
  inspectorName: string;
  notes?: string;
}

export interface ProductionBatch {
  id: string;
  batchNumber: string;
  lineId: string;
  lineName: string;
  targetProductId: string;
  targetProductName: string;
  targetSku: string;
  plannedQuantity: number;
  actualYield: number;
  rejectedQuantity: number;
  status: 'PLANNED' | 'DOUGH_MIXING' | 'SHEETING_LAMINATION' | 'FORMING_CUTTING' | 'BAKING_COOLING' | 'QUALITY_CONTROL' | 'PACKAGING' | 'COMPLETED' | 'CANCELLED';
  ingredients: ProductionIngredientUsage[];
  qc: ProductionQualityCheck;
  operatorName: string;
  supervisorName: string;
  startTime: string;
  endTime?: string;
  expiryDate: string;
  lotCode: string;
  notes?: string;
  stockUpdated: boolean;
  createdAt: string;
}

export type DayOfWeekKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export interface MerchantDaySchedule {
  enabled: boolean;
  openTime: string;  // 24h "HH:MM"
  closeTime: string; // 24h "HH:MM"
}

export interface MerchantPortalSettings {
  alwaysAllowPortalAccess: boolean; // Keep merchant portal sign-in open 24/7
  enforceLoginHours: boolean;       // Enforce daily ordering window hours
  manualLockdown: boolean;          // Pause new order submissions
  lockdownMessage: string;
  closedHoursMessage: string;
  timezone: string;
  autoLogoutOutsideHours: boolean;
  schedule: Record<DayOfWeekKey, MerchantDaySchedule>;
  enforceNextDayCutoff: boolean;    // Cutoff rule for next-day delivery dates
  nextDayCutoffTime: string;        // 24h "HH:MM", e.g. "14:00"
  allowSameDayDelivery: boolean;    // Whether today is allowed as delivery date
  nextDayCutoffMessage: string;
  enforceMoq: boolean;
  globalMinOrderQty: number;
  globalMinLineQty: number;
  globalMinOrderValue: number;
  updatedAt?: string;
  updatedBy?: string;
}

export type LiveNewsCategory =
  | 'ANNOUNCEMENT'
  | 'DISPATCH'
  | 'FINANCE'
  | 'PRODUCTION'
  | 'ALERT';

export interface AdminLiveNewsItem {
  id: string;
  title: string;
  message: string;
  category: LiveNewsCategory;
  priority: 'normal' | 'urgent';
  active: boolean;
  targetModuleId?: string;
  targetSubcategoryId?: string;
  createdBy: string;
  createdAt: string;
}

export type EnquiryStatus = 'NEW' | 'REVIEWING' | 'CONTACTED' | 'QUOTED' | 'CLOSED';

export type EnquiryCustomerType =
  | 'Restaurant'
  | 'Retailer'
  | 'Home Business'
  | 'Business'
  | 'Individual';

export interface EnquiryCartItem {
  id: string;
  productId?: string;
  sku?: string;
  productName: string;
  category?: string;
  packSize?: string;
  quantity: number;
  supplyFormat: SupplyFormatOption;
  moqApplied?: number;
  belowMoq?: boolean;
  notes?: string;
}

export interface CustomerEnquiry {
  id: string;
  enquiryNumber: string;
  source: 'Website Cart' | 'Website Contact' | 'WhatsApp Modal' | 'Manual Entry';
  customerName: string;
  companyName?: string;
  customerType: EnquiryCustomerType;
  email?: string;
  phone?: string;
  deliveryArea?: string;
  preferredSupplyFormat: 'Fresh' | 'Frozen (Retail Distribution)' | 'Both / Mixed';
  items: EnquiryCartItem[];
  totalPacks: number;
  moqStatus: 'WHOLESALE_MOQ_MET' | 'BELOW_MOQ_RETAIL_PRICING' | 'GENERAL_ENQUIRY';
  erpOrderMoqSnapshot?: number;
  erpLineMoqSnapshot?: number;
  message?: string;
  status: EnquiryStatus;
  staffNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ERPDatabase {
  users: User[];
  company: CompanySettings;
  merchantSettings?: MerchantPortalSettings;
  customers: Customer[];
  products: Product[];
  categories?: string[];
  invoices: Invoice[];
  deliveryNotes: DeliveryNote[];
  quotations: Quotation[];
  payments: Payment[];
  merchantPaymentSubmissions?: MerchantPaymentSubmission[];
  creditNotes?: CreditNote[];
  enquiries?: CustomerEnquiry[];
  merchantOrders?: MerchantOrder[];
  merchantReports?: MerchantReport[];
  showcaseProducts?: any[];
  posTransactions?: POSTransaction[];
  posSessions?: POSSession[];
  productionLines?: ProductionLine[];
  productionBatches?: ProductionBatch[];
  leads: Lead[];
  communications: CommunicationLog[];
  staff?: StaffMember[];
  payrollPayouts?: PayrollPayout[];
  attendanceRecords?: AttendanceRecord[];
  stockPurchases?: StockPurchase[];
  stockItemStatuses?: StockItemStatus[];
  stockMovements?: StockMovement[];
  journalEntries?: JournalEntry[];
  loginLogs?: UserLoginLog[];
  liveNews?: AdminLiveNewsItem[];
  lastUpdated: string;
}
