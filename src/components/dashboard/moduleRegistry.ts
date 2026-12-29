import React from 'react';
import { buildLiveWebsiteProducts } from '../showcase/showcaseData';
import {
  LayoutDashboard,
  FileText,
  Sparkles,
  Truck,
  FileSpreadsheet,
  Receipt,
  Users2,
  Package,
  ShoppingBag,
  Wallet,
  Landmark,
  BarChart3,
  Flame,
  ShieldCheck,
  Store,
  Database,
  Building2,
  Plus,
  Tag,
  CheckCircle2,
  Clock,
  AlertTriangle,
  CreditCard,
  Printer,
  Calendar,
  Layers,
  FileCheck,
  Users,
  Briefcase,
  TrendingUp,
  Scale,
  Calculator,
  Percent,
  BookOpen,
  DollarSign,
  QrCode,
  Box,
  Key,
  HardDrive,
  Download,
  Upload,
  UserPlus,
  Shield,
  Search,
  MessageSquare,
  Send,
  FileBox,
  HelpCircle,
  Camera,
  Barcode,
  ArrowRightLeft,
  Globe,
  Bell,
  Smartphone,
  Factory,
  Cpu,
  SlidersHorizontal,
  RotateCcw,
  Inbox,
  Snowflake
} from 'lucide-react';
import {
  Invoice,
  DeliveryNote,
  Quotation,
  Payment,
  Customer,
  Product,
  StockPurchase,
  StockItemStatus,
  StaffMember,
  PayrollPayout,
  StockMovement,
  Lead,
  User,
  CompanySettings,
  MerchantOrder,
  POSTransaction,
  POSSession,
  ProductionLine,
  ProductionBatch,
  MerchantPortalSettings,
  CreditNote,
  CustomerEnquiry,
  AttendanceRecord,
  MerchantPaymentSubmission
} from '../../types/erp';
import { checkMerchantPortalAccess } from '../../utils/merchantRules';

export interface ERPContextState {
  invoices: Invoice[];
  deliveryNotes: DeliveryNote[];
  quotations: Quotation[];
  payments: Payment[];
  creditNotes?: CreditNote[];
  enquiries?: CustomerEnquiry[];
  customers: Customer[];
  products: Product[];
  categories: string[];
  stockPurchases: StockPurchase[];
  stockItemStatuses: StockItemStatus[];
  posTransactions?: POSTransaction[];
  posSessions?: POSSession[];
  productionLines?: ProductionLine[];
  productionBatches?: ProductionBatch[];
  stockMovements: StockMovement[];
  staff: StaffMember[];
  payrollPayouts: PayrollPayout[];
  attendanceRecords?: AttendanceRecord[];
  leads: Lead[];
  users: User[];
  company: CompanySettings;
  merchantOrders?: MerchantOrder[];
  merchantPaymentSubmissions?: MerchantPaymentSubmission[];
  showcaseProducts?: any[];
  merchantSettings?: MerchantPortalSettings;
}

export interface ModuleSubcategory {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: (erp: ERPContextState) => string | undefined;
  actionType: 'filter' | 'tab' | 'modal' | 'view';
  targetConfig?: Record<string, any>;
}

export interface ERPModule {
  id: string;
  number: number;
  title: string;
  shortTitle: string;
  subtitle: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: (erp: ERPContextState) => string | undefined;
  subcategories: ModuleSubcategory[];
}

export const ERP_MODULES: ERPModule[] = [
  // 1. Financial Overview
  {
    id: 'dashboard',
    number: 1,
    title: 'Financial Overview',
    shortTitle: 'Overview',
    subtitle: 'Executive KPIs & Performance',
    description: 'High-level executive financial metrics, revenue, cash collected, and operational KPIs.',
    icon: LayoutDashboard,
    subcategories: [
      {
        id: 'kpi-summary',
        title: 'Executive Summary & KPIs',
        subtitle: 'Key financial performance indicators and health',
        icon: TrendingUp,
        actionType: 'view',
        targetConfig: { view: 'kpi' }
      },
      {
        id: 'revenue-billings',
        title: 'Revenue & Gross Billings',
        subtitle: 'Total commercial invoices billed to date',
        icon: DollarSign,
        actionType: 'view',
        badge: (erp) => `R${erp.invoices.reduce((a, b) => a + b.grandTotal, 0).toLocaleString('en-ZA')}`,
        targetConfig: { view: 'billings' }
      },
      {
        id: 'cash-collected',
        title: 'Cash Collected & Receipts',
        subtitle: 'Reconciled customer payments and EFT receipts',
        icon: CheckCircle2,
        actionType: 'view',
        badge: (erp) => `R${erp.invoices.reduce((a, b) => a + b.amountPaid, 0).toLocaleString('en-ZA')}`,
        targetConfig: { view: 'collections' }
      },
      {
        id: 'accounts-receivable-due',
        title: 'Outstanding Receivables',
        subtitle: 'Customer invoice balances currently due',
        icon: Clock,
        actionType: 'view',
        badge: (erp) => {
          const due = erp.invoices.reduce((a, b) => a + b.balanceDue, 0);
          return due > 0 ? `R${due.toLocaleString('en-ZA')} due` : undefined;
        },
        targetConfig: { view: 'due' }
      },
      {
        id: 'in-transit-deliveries',
        title: 'In-Transit Logistics',
        subtitle: 'Active dispatches out for delivery',
        icon: Truck,
        actionType: 'view',
        badge: (erp) => {
          const c = erp.deliveryNotes.filter((d) => d.status === 'In Transit').length;
          return c > 0 ? `${c} transit` : undefined;
        },
        targetConfig: { view: 'transit' }
      },
      {
        id: 'pending-quotations',
        title: 'Pending Quotations',
        subtitle: 'Open commercial quotes awaiting customer acceptance',
        icon: FileSpreadsheet,
        actionType: 'view',
        badge: (erp) => {
          const c = erp.quotations.filter((q) => q.status === 'Sent' || q.status === 'Accepted').length;
          return c > 0 ? `${c} active` : undefined;
        },
        targetConfig: { view: 'quotes' }
      }
    ]
  },

  // 2. Tax Invoices & Credit Notes
  {
    id: 'invoices',
    number: 2,
    title: 'Tax Invoices & Credit Notes',
    shortTitle: 'Tax Invoices',
    subtitle: 'SARS Billing & Credit Control',
    description: 'Issue South African tax invoices, record customer payments, and manage credit notes.',
    icon: FileText,
    badge: (erp) => {
      const overdue = erp.invoices.filter((i) => i.status === 'Overdue').length;
      if (overdue > 0) return `${overdue} overdue`;
      const unpaid = erp.invoices.filter((i) => i.balanceDue > 0).length;
      return unpaid > 0 ? `${unpaid} due` : undefined;
    },
    subcategories: [
      {
        id: 'create-tax-invoice',
        title: 'Create Tax Invoice',
        subtitle: 'Issue a new compliant commercial tax invoice',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'all-invoices',
        title: 'All Invoices',
        subtitle: 'Complete repository of issued invoices',
        icon: FileText,
        actionType: 'filter',
        badge: (erp) => `${erp.invoices.length} total`,
        targetConfig: { initialStatusFilter: 'ALL' }
      },
      {
        id: 'draft-invoices',
        title: 'Draft Invoices',
        subtitle: 'Unfinalised invoices saved in draft',
        icon: Clock,
        actionType: 'filter',
        badge: (erp) => {
          const c = erp.invoices.filter((i) => i.status === 'Draft').length;
          return c > 0 ? `${c}` : undefined;
        },
        targetConfig: { initialStatusFilter: 'Draft' }
      },
      {
        id: 'paid-invoices',
        title: 'Paid Invoices',
        subtitle: 'Fully settled commercial tax invoices',
        icon: CheckCircle2,
        actionType: 'filter',
        badge: (erp) => {
          const c = erp.invoices.filter((i) => i.status === 'Paid').length;
          return c > 0 ? `${c} paid` : undefined;
        },
        targetConfig: { initialStatusFilter: 'Paid' }
      },
      {
        id: 'unpaid-invoices',
        title: 'Unpaid Invoices',
        subtitle: 'Awaiting payment or partially settled',
        icon: AlertTriangle,
        actionType: 'filter',
        badge: (erp) => {
          const c = erp.invoices.filter((i) => i.status === 'Sent' || i.status === 'Partial').length;
          return c > 0 ? `${c} unpaid` : undefined;
        },
        targetConfig: { initialStatusFilter: 'Sent' }
      },
      {
        id: 'overdue-invoices',
        title: 'Overdue Invoices',
        subtitle: 'Exceeded credit terms and due dates',
        icon: Clock,
        actionType: 'filter',
        badge: (erp) => {
          const c = erp.invoices.filter((i) => i.status === 'Overdue').length;
          return c > 0 ? `${c} overdue` : undefined;
        },
        targetConfig: { initialStatusFilter: 'Overdue' }
      },
      {
        id: 'credit-notes',
        title: 'Credit Notes & Refunds',
        subtitle: 'Customer returns, discounts & linked refunds',
        icon: RotateCcw,
        actionType: 'view',
        badge: (erp) => {
          const c = (erp.creditNotes || []).filter((cn) => cn.status !== 'Voided').length;
          return c > 0 ? `${c} issued` : undefined;
        },
        targetConfig: { initialTab: 'credit-notes' }
      },
      {
        id: 'customer-statements',
        title: 'Customer Statements',
        subtitle: 'Monthly statements of accounts & balances',
        icon: Receipt,
        actionType: 'tab',
        targetConfig: { initialTab: 'statements' }
      },
      {
        id: 'invoice-templates',
        title: 'Invoice Templates',
        subtitle: 'Branded layout, print & PDF templates',
        icon: Sparkles,
        actionType: 'tab',
        targetConfig: { initialTab: 'templates' }
      }
    ]
  },

  // 3. Luxury Invoice Studio
  {
    id: 'invoice-studio',
    number: 3,
    title: 'Luxury Invoice Studio',
    shortTitle: 'Invoice Studio',
    subtitle: 'Branded Layout & Design',
    description: 'High-end artisan document studio for luxury invoice templates and visual typography.',
    icon: Sparkles,
    subcategories: [
      {
        id: 'studio-invoices',
        title: 'Studio Invoices Canvas',
        subtitle: 'View and preview high-end luxury invoices',
        icon: FileText,
        actionType: 'tab',
        targetConfig: { initialTab: 'list' }
      },
      {
        id: 'create-luxury-invoice',
        title: 'Create Luxury Invoice',
        subtitle: 'Design bespoke invoice with live preview',
        icon: Plus,
        actionType: 'tab',
        targetConfig: { initialTab: 'create' }
      },
      {
        id: 'luxury-branding-settings',
        title: 'Brand Crest & Settings',
        subtitle: 'Configure company crest, layout & banking',
        icon: Building2,
        actionType: 'tab',
        targetConfig: { initialTab: 'settings' }
      },
      {
        id: 'document-typography',
        title: 'Document Typography',
        subtitle: 'Artisan serif styling & copper accents',
        icon: Sparkles,
        actionType: 'tab',
        targetConfig: { initialTab: 'settings' }
      },
      {
        id: 'pdf-export-studio',
        title: 'PDF & Print Export',
        subtitle: 'High-resolution PDF generation ready for clients',
        icon: Printer,
        actionType: 'tab',
        targetConfig: { initialTab: 'list' }
      }
    ]
  },

  // 4. Delivery Notes & Proof of Delivery
  {
    id: 'delivery-notes',
    number: 4,
    title: 'Delivery Notes & Proof of Delivery',
    shortTitle: 'Delivery & POD',
    subtitle: 'Dispatch & Digital Signatures',
    description: 'Manage delivery notes, dispatch schedules, and capture touch-screen POD signatures.',
    icon: Truck,
    badge: (erp) => {
      const inTransit = erp.deliveryNotes.filter((d) => d.status === 'In Transit').length;
      return inTransit > 0 ? `${inTransit} transit` : undefined;
    },
    subcategories: [
      {
        id: 'all-delivery-notes',
        title: 'All Delivery Notes',
        subtitle: 'Complete archive of dispatch records',
        icon: Truck,
        actionType: 'filter',
        badge: (erp) => `${erp.deliveryNotes.length}`,
        targetConfig: { initialStatusFilter: 'ALL' }
      },
      {
        id: 'in-transit-deliveries',
        title: 'In Transit Deliveries',
        subtitle: 'Vehicles currently out on delivery routes',
        icon: Truck,
        actionType: 'filter',
        badge: (erp) => {
          const c = erp.deliveryNotes.filter((d) => d.status === 'In Transit').length;
          return c > 0 ? `${c} active` : undefined;
        },
        targetConfig: { initialStatusFilter: 'In Transit' }
      },
      {
        id: 'delivered-pods',
        title: 'Delivered & POD Signed',
        subtitle: 'Completed deliveries with customer sign-off',
        icon: CheckCircle2,
        actionType: 'filter',
        badge: (erp) => {
          const c = erp.deliveryNotes.filter((d) => d.status === 'Delivered').length;
          return c > 0 ? `${c} signed` : undefined;
        },
        targetConfig: { initialStatusFilter: 'Delivered' }
      },
      {
        id: 'pending-dispatch',
        title: 'Pending Dispatch',
        subtitle: 'Orders packaged awaiting driver collection',
        icon: Clock,
        actionType: 'filter',
        targetConfig: { initialStatusFilter: 'Pending' }
      },
      {
        id: 'capture-digital-pod',
        title: 'Capture Digital POD',
        subtitle: 'Touchscreen signature capture for received goods',
        icon: FileCheck,
        actionType: 'modal',
        targetConfig: { initialAction: 'capture-pod' }
      },
      {
        id: 'print-delivery-slips',
        title: 'Print Delivery Slips',
        subtitle: 'Print physical driver slips with branch addresses',
        icon: Printer,
        actionType: 'view',
        targetConfig: { initialAction: 'print' }
      }
    ]
  },

  // 5. Quotations & Estimates
  {
    id: 'quotations',
    number: 5,
    title: 'Quotations & Estimates',
    shortTitle: 'Quotations',
    subtitle: 'Commercial Proposals & Pricing',
    description: 'Generate commercial quotations, track expiry dates, and convert to invoices in one click.',
    icon: FileSpreadsheet,
    badge: (erp) => {
      const active = erp.quotations.filter((q) => q.status === 'Sent' || q.status === 'Accepted').length;
      return active > 0 ? `${active} active` : undefined;
    },
    subcategories: [
      {
        id: 'create-quotation',
        title: 'Create Quotation',
        subtitle: 'Draft a new pricing estimate for client review',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'all-quotations',
        title: 'All Quotations',
        subtitle: 'Complete list of quotations and proposals',
        icon: FileSpreadsheet,
        actionType: 'filter',
        badge: (erp) => `${erp.quotations.length}`,
        targetConfig: { initialStatusFilter: 'ALL' }
      },
      {
        id: 'pending-quotes',
        title: 'Sent / Pending Quotes',
        subtitle: 'Quotations sent awaiting customer decision',
        icon: Clock,
        actionType: 'filter',
        badge: (erp) => {
          const c = erp.quotations.filter((q) => q.status === 'Sent').length;
          return c > 0 ? `${c}` : undefined;
        },
        targetConfig: { initialStatusFilter: 'Sent' }
      },
      {
        id: 'accepted-quotes',
        title: 'Accepted Quotations',
        subtitle: 'Approved by customer, ready for billing',
        icon: CheckCircle2,
        actionType: 'filter',
        badge: (erp) => {
          const c = erp.quotations.filter((q) => q.status === 'Accepted').length;
          return c > 0 ? `${c} approved` : undefined;
        },
        targetConfig: { initialStatusFilter: 'Accepted' }
      },
      {
        id: 'convert-to-invoice',
        title: 'Convert to Tax Invoice',
        subtitle: 'Instant 1-click tax invoice generation',
        icon: FileText,
        actionType: 'view',
        targetConfig: { initialStatusFilter: 'Accepted' }
      },
      {
        id: 'expired-quotes',
        title: 'Expired Quotations',
        subtitle: 'Quotations past 30-day validity window',
        icon: AlertTriangle,
        actionType: 'filter',
        targetConfig: { initialStatusFilter: 'Expired' }
      }
    ]
  },

  // 6. Accounts Receivable
  {
    id: 'payments',
    number: 6,
    title: 'Accounts Receivable',
    shortTitle: 'Receivables',
    subtitle: 'Payment Receipts & Reconciliation',
    description: 'Capture bank transfers, EFT payments, cash, and reconcile outstanding customer balances.',
    icon: Receipt,
    badge: (erp) => {
      const total = erp.payments.reduce((a, b) => a + b.amount, 0);
      return total > 0 ? `R${total.toLocaleString('en-ZA')}` : undefined;
    },
    subcategories: [
      {
        id: 'record-payment',
        title: 'Record Payment / EFT',
        subtitle: 'Capture a received payment against an invoice',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'all-payments',
        title: 'All Payment Transactions',
        subtitle: 'Historical ledger of customer settlements',
        icon: Receipt,
        actionType: 'filter',
        badge: (erp) => `${erp.payments.length}`,
        targetConfig: { initialMethodFilter: 'ALL' }
      },
      {
        id: 'eft-payments',
        title: 'Bank Transfer / EFT Receipts',
        subtitle: 'Electronic fund transfers from customer banks',
        icon: Building2,
        actionType: 'filter',
        targetConfig: { initialMethodFilter: 'Bank Transfer / EFT' }
      },
      {
        id: 'cash-payments',
        title: 'Cash & POS Collections',
        subtitle: 'Direct cash collections and receipts',
        icon: DollarSign,
        actionType: 'filter',
        targetConfig: { initialMethodFilter: 'Cash' }
      },
      {
        id: 'card-payments',
        title: 'Credit / Debit Card',
        subtitle: 'Point of sale and merchant card payments',
        icon: CreditCard,
        actionType: 'filter',
        targetConfig: { initialMethodFilter: 'Credit/Debit Card' }
      },
      {
        id: 'customer-reconciliation',
        title: 'Reconciliation & Ledgers',
        subtitle: 'Verify invoice balances against recorded payments',
        icon: Scale,
        actionType: 'view',
        targetConfig: { view: 'reconciliation' }
      }
    ]
  },

  // 7. Customers & Branches
  {
    id: 'customers',
    number: 7,
    title: 'Customers & Branches',
    shortTitle: 'Customers',
    subtitle: 'Commercial Directory & Sites',
    description: 'Manage commercial retailers, multi-branch shipping destinations, credit terms, and merchant portals.',
    icon: Users2,
    badge: (erp) => `${erp.customers.length} accounts`,
    subcategories: [
      {
        id: 'customer-directory',
        title: 'Customer Directory',
        subtitle: 'All commercial client accounts and details',
        icon: Users2,
        actionType: 'view',
        badge: (erp) => `${erp.customers.length}`,
        targetConfig: { initialTab: 'directory' }
      },
      {
        id: 'add-new-customer',
        title: 'Add New Customer',
        subtitle: 'Onboard a new wholesale or retail client',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'branches-directory',
        title: 'Branches & Delivery Sites',
        subtitle: 'Durban Central, regional stores and depots',
        icon: Store,
        actionType: 'view',
        targetConfig: { initialTab: 'branches' }
      },
      {
        id: 'credit-limits-terms',
        title: 'Credit Limits & Payment Terms',
        subtitle: 'Configure 30-day accounts and limits',
        icon: CreditCard,
        actionType: 'view',
        targetConfig: { initialTab: 'terms' }
      },
      {
        id: 'customer-statements-view',
        title: 'Customer Balance Statements',
        subtitle: 'View statements of accounts per customer',
        icon: FileText,
        actionType: 'view',
        targetConfig: { initialTab: 'statements' }
      },
      {
        id: 'linked-merchants',
        title: 'Linked Merchant Portals',
        subtitle: 'Branch login portals connected to accounts',
        icon: Store,
        actionType: 'view',
        targetConfig: { initialTab: 'merchants' }
      }
    ]
  },

  // 8. Bakery & Product Catalogue
  {
    id: 'catalog',
    number: 8,
    title: 'Bakery & Product Catalogue',
    shortTitle: 'Bakery Catalog',
    subtitle: 'Products, Pricing & Categories',
    description: 'Bakery pastry catalogue, wholesale & retail price lists, unit sizing, and category management.',
    icon: Package,
    badge: (erp) => `${erp.products.length} products`,
    subcategories: [
      {
        id: 'website-showcase-products',
        title: '🌐 Public Website Showcase Products',
        subtitle: 'Add or remove products shown on website with WhatsApp order options',
        icon: Globe,
        actionType: 'tab',
        badge: (erp) => `${buildLiveWebsiteProducts(erp.products || [], erp.showcaseProducts || []).length} live`,
        targetConfig: { initialTab: 'catalog', initialCategoryFilter: 'ALL' }
      },
      {
        id: 'product-catalogue',
        title: 'Product Catalogue',
        subtitle: 'Complete list of bakery items and specs',
        icon: Package,
        actionType: 'tab',
        targetConfig: { initialTab: 'catalog', initialCategoryFilter: 'ALL' }
      },
      {
        id: 'product-categories',
        title: 'Product Categories',
        subtitle: 'Dedicated category manager and sorting',
        icon: Layers,
        actionType: 'tab',
        badge: (erp) => `${erp.categories.length} categories`,
        targetConfig: { initialTab: 'categories' }
      },
      {
        id: 'samoosa-pastry',
        title: 'Samoosa Pastry',
        subtitle: 'Authentic thin & crispy pastry sheets',
        icon: Tag,
        actionType: 'filter',
        targetConfig: { initialTab: 'catalog', initialSearch: 'Samoosa' }
      },
      {
        id: 'spring-roll-pastry',
        title: 'Spring Roll Pastry',
        subtitle: 'High-tensile golden-fry spring roll wrappers',
        icon: Tag,
        actionType: 'filter',
        targetConfig: { initialTab: 'catalog', initialSearch: 'Spring Roll' }
      },
      {
        id: 'tortilla-wraps',
        title: 'Tortilla Wraps',
        subtitle: 'Artisanal soft-baked flour wraps',
        icon: Tag,
        actionType: 'filter',
        targetConfig: { initialTab: 'catalog', initialSearch: 'Tortilla' }
      },
      {
        id: 'rotis',
        title: 'Rotis',
        subtitle: 'Homestyle flaky and layered rotis',
        icon: Tag,
        actionType: 'filter',
        targetConfig: { initialTab: 'catalog', initialSearch: 'Roti' }
      },
      {
        id: 'product-pricing',
        title: 'Product Pricing',
        subtitle: 'Standard unit pricing and margins',
        icon: DollarSign,
        actionType: 'view',
        targetConfig: { initialTab: 'catalog', focusColumn: 'price' }
      },
      {
        id: 'wholesale-price-lists',
        title: 'Wholesale Price Lists',
        subtitle: 'Volume discount tiers for commercial distributors',
        icon: FileSpreadsheet,
        actionType: 'view',
        targetConfig: { initialTab: 'catalog', tier: 'wholesale' }
      },
      {
        id: 'retail-price-lists',
        title: 'Sub MOQ Price Lists',
        subtitle: 'Direct consumer and merchant shelf pricing',
        icon: Store,
        actionType: 'view',
        targetConfig: { initialTab: 'catalog', tier: 'retail' }
      },
      {
        id: 'product-images-packaging',
        title: 'Product Images & Packaging',
        subtitle: 'Pack sizes, box quantities & presentation',
        icon: Box,
        actionType: 'view',
        targetConfig: { initialTab: 'catalog', focusColumn: 'packSize' }
      },
      {
        id: 'product-barcodes',
        title: 'Product Barcodes',
        subtitle: 'SKU codes and retail barcode identifiers',
        icon: QrCode,
        actionType: 'view',
        targetConfig: { initialTab: 'catalog', focusColumn: 'sku' }
      },
      {
        id: 'units-of-measurement',
        title: 'Units of Measurement',
        subtitle: 'Each, packs, kilograms & cartons',
        icon: Scale,
        actionType: 'view',
        targetConfig: { initialTab: 'catalog', focusColumn: 'physicalSize' }
      }
    ]
  },

  // 9. Stock Capturing & Slips
  {
    id: 'stock',
    number: 9,
    title: 'Stock Capturing & Slips',
    shortTitle: 'Stock & Slips',
    subtitle: 'Purchase Slips & Finished Goods',
    description: 'Capture supplier purchase receipts with camera/slip scans, track raw materials and finished goods status.',
    icon: ShoppingBag,
    badge: (erp) => {
      const out = (erp.stockItemStatuses || []).filter((s) => s.isFinished || s.quantityOnHand <= 0).length;
      return out > 0 ? `${out} out of stock` : undefined;
    },
    subcategories: [
      {
        id: 'barcode-scanner-movement',
        title: '📱 Phone Camera Barcode Scanner',
        subtitle: 'Camera scan barcodes & record instant movements',
        icon: Camera,
        actionType: 'modal',
        badge: (erp) => `${(erp.stockMovements || []).length} logged`,
        targetConfig: { initialTab: 'movements', initialOpenScanner: true }
      },
      {
        id: 'stock-movements-history',
        title: 'Stock Movements Audit Trail',
        subtitle: 'Intakes, dispatches, branch transfers & reconciliations',
        icon: ArrowRightLeft,
        actionType: 'tab',
        badge: (erp) => `${(erp.stockMovements || []).length} logs`,
        targetConfig: { initialTab: 'movements' }
      },
      {
        id: 'capture-purchase-slip',
        title: 'Capture Purchase Slip',
        subtitle: 'Upload or snap supplier purchase receipt',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'purchase-slips-history',
        title: 'Purchase Slips History',
        subtitle: 'Archive of supplier purchases & invoices',
        icon: Receipt,
        actionType: 'tab',
        badge: (erp) => `${erp.stockPurchases.length}`,
        targetConfig: { initialTab: 'purchases' }
      },
      {
        id: 'finished-goods-status',
        title: 'Finished Goods Status',
        subtitle: 'Real-time bakery inventory status per branch',
        icon: CheckCircle2,
        actionType: 'tab',
        badge: (erp) => `${(erp.stockItemStatuses || []).length} tracked`,
        targetConfig: { initialTab: 'branch-status' }
      },
      {
        id: 'in-stock-items',
        title: 'In-Stock Items',
        subtitle: 'Bakery items currently available for dispatch',
        icon: CheckCircle2,
        actionType: 'filter',
        targetConfig: { initialTab: 'branch-status', initialStatusFilter: 'IN_STOCK' }
      },
      {
        id: 'finished-out-of-stock',
        title: 'Finished / Out of Stock',
        subtitle: 'Items depleted requiring immediate bake batch',
        icon: AlertTriangle,
        actionType: 'filter',
        badge: (erp) => {
          const c = (erp.stockItemStatuses || []).filter((s) => s.isFinished || s.quantityOnHand <= 0).length;
          return c > 0 ? `${c} out` : undefined;
        },
        targetConfig: { initialTab: 'branch-status', initialStatusFilter: 'FINISHED' }
      },
      {
        id: 'supplier-directory',
        title: 'Supplier Invoices & Slips',
        subtitle: 'Breakdown of supplier spend and materials',
        icon: Building2,
        actionType: 'view',
        targetConfig: { initialTab: 'purchases' }
      }
    ]
  },

  // 10. Staff & Monthly Payroll
  {
    id: 'payroll',
    number: 10,
    title: 'Staff & Monthly Payroll',
    shortTitle: 'Staff Payroll',
    subtitle: 'Salaries, Wage Slips & Team',
    description: 'Process monthly staff payroll, manage production bakery staff, overtime, and salary payout records.',
    icon: Wallet,
    badge: (erp) => `${erp.staff.length} staff`,
    subcategories: [
      {
        id: 'monthly-payroll-payouts',
        title: 'Monthly Payroll Payouts',
        subtitle: 'Process and review monthly salary runs',
        icon: Wallet,
        actionType: 'tab',
        badge: (erp) => `${erp.payrollPayouts.length} slips`,
        targetConfig: { initialTab: 'payouts' }
      },
      {
        id: 'staff-directory',
        title: 'Staff Directory',
        subtitle: 'Complete list of bakery personnel',
        icon: Users,
        actionType: 'tab',
        badge: (erp) => `${erp.staff.length} staff`,
        targetConfig: { initialTab: 'staff' }
      },
      {
        id: 'add-new-staff',
        title: 'Add New Staff Member',
        subtitle: 'Register new employee with ID and salary',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'paid-salary-slips',
        title: 'Paid Salary Slips',
        subtitle: 'Disbursed salaries for the current month',
        icon: CheckCircle2,
        actionType: 'filter',
        targetConfig: { initialTab: 'payouts', initialStatusFilter: 'Paid' }
      },
      {
        id: 'pending-payroll',
        title: 'Pending Payroll',
        subtitle: 'Scheduled wage payouts awaiting sign-off',
        icon: Clock,
        actionType: 'filter',
        targetConfig: { initialTab: 'payouts', initialStatusFilter: 'Pending' }
      },
      {
        id: 'bakery-production-team',
        title: 'Bakery Production Team',
        subtitle: 'Kitchen, kneaders, pastry rollers & dispatch',
        icon: Briefcase,
        actionType: 'filter',
        targetConfig: { initialTab: 'staff', initialDepartmentFilter: 'Production' }
      }
    ]
  },

  // 11. Accounting & Ledgers
  {
    id: 'accounting',
    number: 11,
    title: 'Accounting & Ledgers',
    shortTitle: 'Accounting',
    subtitle: 'General Ledger, P&L & Balance Sheet',
    description: 'Comprehensive double-entry general ledger, Chart of Accounts, Trial Balance, P&L, and SARS VAT 201.',
    icon: Landmark,
    subcategories: [
      {
        id: 'accounting-overview',
        title: 'Accounting Overview',
        subtitle: 'Financial health, operating profit & net margin',
        icon: TrendingUp,
        actionType: 'tab',
        targetConfig: { initialTab: 'overview' }
      },
      {
        id: 'chart-of-accounts',
        title: 'Chart of Accounts (COA)',
        subtitle: 'Assets, liabilities, equity, revenue & expenses',
        icon: Layers,
        actionType: 'tab',
        targetConfig: { initialTab: 'chart-of-accounts' }
      },
      {
        id: 'trial-balance',
        title: 'Trial Balance',
        subtitle: 'Debit vs Credit balance verification',
        icon: Scale,
        actionType: 'tab',
        targetConfig: { initialTab: 'trial-balance' }
      },
      {
        id: 'profit-and-loss',
        title: 'Profit & Loss (Income Statement)',
        subtitle: 'Revenue, cost of sales & net income',
        icon: TrendingUp,
        actionType: 'tab',
        targetConfig: { initialTab: 'profit-and-loss' }
      },
      {
        id: 'balance-sheet',
        title: 'Balance Sheet',
        subtitle: 'Financial position: assets, liabilities & equity',
        icon: Landmark,
        actionType: 'tab',
        targetConfig: { initialTab: 'balance-sheet' }
      },
      {
        id: 'ar-aging',
        title: 'Accounts Receivable Aging',
        subtitle: '30, 60, 90+ days aging breakdown',
        icon: Clock,
        actionType: 'tab',
        targetConfig: { initialTab: 'ar-aging' }
      },
      {
        id: 'vat-201',
        title: 'SARS VAT 201 Return',
        subtitle: 'Standard South African 15% VAT output vs input',
        icon: Percent,
        actionType: 'tab',
        targetConfig: { initialTab: 'vat-201' }
      },
      {
        id: 'journal-entries',
        title: 'Journal Entries & Adjustments',
        subtitle: 'Manual double-entry adjusting journals',
        icon: BookOpen,
        actionType: 'tab',
        targetConfig: { initialTab: 'journal-entries' }
      }
    ]
  },

  // 12. 52-Week Reports
  {
    id: 'reports',
    number: 12,
    title: '52-Week Reports',
    shortTitle: '52-Week Reports',
    subtitle: 'Annual Trajectory & Trend Analytics',
    description: 'Longitudinal business analytics across 52 weeks, monthly comparisons, and customer contribution charts.',
    icon: BarChart3,
    subcategories: [
      {
        id: 'weekly-reports',
        title: '52-Week Revenue Trajectory',
        subtitle: 'Weekly breakdown across the entire financial year',
        icon: BarChart3,
        actionType: 'filter',
        targetConfig: { period: 'weekly' }
      },
      {
        id: 'monthly-reports',
        title: 'Monthly Comparison Reports',
        subtitle: 'Month-on-month revenue and collection trends',
        icon: Calendar,
        actionType: 'filter',
        targetConfig: { period: 'monthly' }
      },
      {
        id: 'quarterly-reports',
        title: 'Quarterly Executive Summary',
        subtitle: 'Q1, Q2, Q3, Q4 consolidated summaries',
        icon: TrendingUp,
        actionType: 'filter',
        targetConfig: { period: 'quarterly' }
      },
      {
        id: 'annual-report',
        title: 'Annual Consolidated Financials',
        subtitle: 'Complete year-end commercial report',
        icon: Landmark,
        actionType: 'filter',
        targetConfig: { period: 'annual' }
      },
      {
        id: 'customer-contribution',
        title: 'Customer Revenue Contribution',
        subtitle: 'Ranked client billing and collection share',
        icon: Users2,
        actionType: 'view',
        targetConfig: { view: 'customer-breakdown' }
      },
      {
        id: 'print-financial-reports',
        title: 'Print & Export Financials',
        subtitle: 'High-resolution PDF or CSV export for auditors',
        icon: Printer,
        actionType: 'view',
        targetConfig: { view: 'export' }
      }
    ]
  },

  // 13. Sales Leads & CRM
  {
    id: 'crm',
    number: 13,
    title: 'Sales Leads & CRM',
    shortTitle: 'Sales CRM',
    subtitle: 'Pipeline, Leads & Communications',
    description: 'Track retail wholesale prospects, commercial pipelines, meetings, calls, and customer conversion.',
    icon: Flame,
    badge: (erp) => {
      const c = erp.leads.length;
      return c > 0 ? `${c} leads` : undefined;
    },
    subcategories: [
      {
        id: 'sales-pipeline',
        title: 'Sales Pipeline (Kanban)',
        subtitle: 'Deal stages: New, Contacted, Qualified & Won',
        icon: Flame,
        actionType: 'tab',
        badge: (erp) => `${erp.leads.length}`,
        targetConfig: { initialTab: 'pipeline' }
      },
      {
        id: 'create-sales-lead',
        title: 'Create New Sales Lead',
        subtitle: 'Capture a potential new client inquiry',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'communication-log',
        title: 'Communication & Call Logs',
        subtitle: 'History of client calls, meetings and emails',
        icon: MessageSquare,
        actionType: 'tab',
        targetConfig: { initialTab: 'communications' }
      },
      {
        id: 'new-leads-stage',
        title: 'New Prospects',
        subtitle: 'Incoming enquiries requiring qualification',
        icon: Clock,
        actionType: 'filter',
        targetConfig: { initialTab: 'pipeline', stage: 'New' }
      },
      {
        id: 'qualified-commercial',
        title: 'Qualified Commercial Accounts',
        subtitle: 'Vetted retailers ready for contract signing',
        icon: CheckCircle2,
        actionType: 'filter',
        targetConfig: { initialTab: 'pipeline', stage: 'Qualified' }
      },
      {
        id: 'won-deals',
        title: 'Won & Onboarded Clients',
        subtitle: 'Successfully converted to commercial customers',
        icon: TrendingUp,
        actionType: 'filter',
        targetConfig: { initialTab: 'pipeline', stage: 'Won' }
      }
    ]
  },

  // 14. User Management
  {
    id: 'users',
    number: 14,
    title: 'User Management',
    shortTitle: 'User Accounts',
    subtitle: 'RBAC Roles, Logins & Security',
    description: 'Manage staff accounts, Super Admin credentials, role-based access permissions, and audit logs.',
    icon: ShieldCheck,
    badge: (erp) => `${erp.users.length} users`,
    subcategories: [
      {
        id: 'all-users',
        title: 'All System Users & Accounts',
        subtitle: 'Full list of active administrator logins',
        icon: Users,
        actionType: 'view',
        badge: (erp) => `${erp.users.length}`,
        targetConfig: { initialRoleFilter: 'ALL' }
      },
      {
        id: 'create-erp-user',
        title: 'Add New ERP User',
        subtitle: 'Provision a new operator or supervisor',
        icon: UserPlus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'super-admin-users',
        title: 'Super Admin Credentials',
        subtitle: 'Master administrators with full privileges',
        icon: Shield,
        actionType: 'filter',
        targetConfig: { initialRoleFilter: 'super_admin' }
      },
      {
        id: 'admin-google-authenticator',
        title: 'Google Authenticator (2FA)',
        subtitle: 'Set up 6-digit phone app verification for Admin ERP login',
        icon: ShieldCheck,
        actionType: 'tab',
        badge: (erp) => {
          const enabledCount = erp.users.filter((u) => u.role !== 'merchant' && u.totpEnabled).length;
          return enabledCount > 0 ? `${enabledCount} Active` : 'Setup';
        },
        targetConfig: { initialTab: 'totp' }
      },
      {
        id: 'financial-controllers',
        title: 'Financial Controllers',
        subtitle: 'Invoicing and accounting permissions',
        icon: Landmark,
        actionType: 'filter',
        targetConfig: { initialRoleFilter: 'accountant' }
      },
      {
        id: 'logistics-dispatchers',
        title: 'Logistics & Dispatchers',
        subtitle: 'Delivery notes and driver POD access',
        icon: Truck,
        actionType: 'filter',
        targetConfig: { initialRoleFilter: 'logistics' }
      },
      {
        id: 'merchant-users',
        title: 'Merchant Branch Accounts',
        subtitle: 'Client merchant portal accounts',
        icon: Store,
        actionType: 'filter',
        targetConfig: { initialRoleFilter: 'merchant' }
      }
    ]
  },

  // 15. Merchants & Branches
  {
    id: 'merchants',
    number: 15,
    title: 'Merchants & Branches',
    shortTitle: 'Merchants',
    subtitle: 'Retail Hubs & Branch Logins',
    description: 'Provision self-service portal accounts for merchant branches to view their own invoices and statements.',
    icon: Store,
    badge: (erp) => {
      const c = erp.users.filter((u) => u.role === 'merchant').length;
      return `${c} hubs`;
    },
    subcategories: [
      {
        id: 'all-merchants',
        title: 'Merchant Hubs Directory',
        subtitle: 'All provisioned branch merchant logins',
        icon: Store,
        actionType: 'view',
        badge: (erp) => `${erp.users.filter((u) => u.role === 'merchant').length}`,
        targetConfig: { initialBranchFilter: 'ALL' }
      },
      {
        id: 'create-merchant',
        title: 'Provision Merchant Account',
        subtitle: 'Create portal credentials for branch manager',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'durban-central-merchants',
        title: 'Durban Central Merchants',
        subtitle: 'Merchants mapped to Durban Central branch',
        icon: Store,
        actionType: 'filter',
        targetConfig: { initialBranchFilter: 'Durban Central' }
      },
      {
        id: 'customer-account-linking',
        title: 'Customer Account Linkages',
        subtitle: 'Map merchant logins to commercial invoices',
        icon: Users2,
        actionType: 'view',
        targetConfig: { focus: 'link' }
      },
      {
        id: 'branch-statement-permissions',
        title: 'Branch Statement Access',
        subtitle: 'Allow merchants to view invoices & delivery PODs',
        icon: FileText,
        actionType: 'view',
        targetConfig: { focus: 'permissions' }
      },
      {
        id: 'merchant-security',
        title: 'Security & PIN Access',
        subtitle: 'Reset passwords and manage branch security',
        icon: Key,
        actionType: 'view',
        targetConfig: { focus: 'security' }
      }
    ]
  },

  // 16. Database Explorer
  {
    id: 'database',
    number: 16,
    title: 'Database Explorer',
    shortTitle: 'Database',
    subtitle: 'Collections, Backups & Portability',
    description: 'Inspect live database collections, download encrypted JSON backups, or restore cloud snapshots.',
    icon: Database,
    subcategories: [
      {
        id: 'db-invoices',
        title: 'Invoices Collection',
        subtitle: 'Raw document records for all tax invoices',
        icon: FileText,
        actionType: 'tab',
        targetConfig: { initialCollection: 'invoices' }
      },
      {
        id: 'db-customers',
        title: 'Customers & Branches Store',
        subtitle: 'Raw document records for commercial clients',
        icon: Users2,
        actionType: 'tab',
        targetConfig: { initialCollection: 'customers' }
      },
      {
        id: 'db-stock',
        title: 'Stock & Slips Collection',
        subtitle: 'Supplier purchase slips and item statuses',
        icon: ShoppingBag,
        actionType: 'tab',
        targetConfig: { initialCollection: 'stockPurchases' }
      },
      {
        id: 'export-full-backup',
        title: 'Export Full JSON Backup',
        subtitle: 'Download complete system snapshot to disk',
        icon: Download,
        actionType: 'modal',
        targetConfig: { initialAction: 'export' }
      },
      {
        id: 'restore-cloud-snapshot',
        title: 'Restore Cloud Snapshot',
        subtitle: 'Import previous JSON archive safely',
        icon: Upload,
        actionType: 'modal',
        targetConfig: { initialAction: 'restore' }
      },
      {
        id: 'cloud-sync-inspector',
        title: 'Cloud Database Status',
        subtitle: 'Firestore persistence & connectivity telemetry',
        icon: HardDrive,
        actionType: 'view',
        targetConfig: { initialAction: 'status' }
      }
    ]
  },

  // 17. Company & Banking
  {
    id: 'settings',
    number: 17,
    title: 'Company & Banking',
    shortTitle: 'Settings',
    subtitle: 'Branding, Bank Accounts & Profile',
    description: 'Official Savouré registered company details, banking information, VAT numbers, and emblem configuration.',
    icon: Building2,
    subcategories: [
      {
        id: 'legal-business-profile',
        title: 'Legal Business Profile',
        subtitle: 'Company name, registration number & contact',
        icon: Building2,
        actionType: 'view',
        targetConfig: { initialSection: 'profile' }
      },
      {
        id: 'banking-eft-settlement',
        title: 'Banking & EFT Settlement',
        subtitle: 'Official bank name, account number & branch code',
        icon: CreditCard,
        actionType: 'view',
        targetConfig: { initialSection: 'banking' }
      },
      {
        id: 'official-brand-emblem',
        title: 'Official Brand Crest & Logo',
        subtitle: 'Upload and configure master emblems',
        icon: Sparkles,
        actionType: 'view',
        targetConfig: { initialSection: 'logo' }
      },
      {
        id: 'sars-vat-registration',
        title: 'SARS VAT & Tax Configuration',
        subtitle: 'VAT registration number & tax invoice rules',
        icon: Percent,
        actionType: 'view',
        targetConfig: { initialSection: 'vat' }
      },
      {
        id: 'default-payment-terms',
        title: 'Payment Terms & Notes',
        subtitle: 'Default invoice footnote & settlement terms',
        icon: FileText,
        actionType: 'view',
        targetConfig: { initialSection: 'terms' }
      },
      {
        id: 'physical-postal-address',
        title: 'Bakery Facility Details',
        subtitle: 'Operational facility & dispatch details',
        icon: Building2,
        actionType: 'view',
        targetConfig: { initialSection: 'address' }
      }
    ]
  },

  // 18. Website Showcase Products Management
  {
    id: 'website-showcase',
    number: 18,
    title: 'Website Showcase Management',
    shortTitle: 'Website Showcase',
    subtitle: 'Add & Remove Products on Website',
    description: 'Directly manage the products presented on the public Savouré website showcase, upload images, set badges, and configure WhatsApp lead routing.',
    icon: Globe,
    badge: (erp) => `${buildLiveWebsiteProducts(erp.products || [], erp.showcaseProducts || []).length} live`,
    subcategories: [
      {
        id: 'showcase-catalog',
        title: 'Live Website Products',
        subtitle: 'Review all products currently visible on public site',
        icon: Globe,
        actionType: 'view',
        targetConfig: { view: 'catalog' }
      },
      {
        id: 'showcase-add',
        title: 'Add New Product to Website',
        subtitle: 'Publish new roti, wrap, samosa, or roll pack',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { openAdd: true }
      },
      {
        id: 'showcase-hero-features',
        title: 'Featured Hero Specials',
        subtitle: 'Select items highlighted on website home carousel',
        icon: Sparkles,
        actionType: 'view',
        targetConfig: { filter: 'featured' }
      },
      {
        id: 'showcase-preview',
        title: 'Launch Live Public Site',
        subtitle: 'Experience customer view with warm aesthetic',
        icon: Globe,
        actionType: 'view',
        targetConfig: { action: 'preview' }
      }
    ]
  },

  // 19. Merchant B2B Orders & FCM Push Dispatch
  {
    id: 'merchant-orders',
    number: 19,
    title: 'Merchant Orders & FCM Push',
    shortTitle: 'Merchant Orders',
    subtitle: 'B2B Orders, Notifications & Invoicing',
    description: 'Central queue for merchant wholesale orders, Firebase Cloud Messaging push alerts to phones and desktops, kitchen preparation, and 1-click tax invoice generation.',
    icon: ShoppingBag,
    badge: (erp) => {
      const pending = (erp.merchantOrders || []).filter((o: any) => o.status === 'PENDING').length;
      return pending > 0 ? `${pending} pending` : undefined;
    },
    subcategories: [
      {
        id: 'orders-all',
        title: 'All Commercial Orders',
        subtitle: 'Full list of merchant wholesale requisitions',
        icon: ShoppingBag,
        actionType: 'view',
        targetConfig: { initialStatusFilter: 'ALL' }
      },
      {
        id: 'orders-pending',
        title: 'Pending Bakery Approval',
        subtitle: 'Incoming orders awaiting bakery acceptance',
        icon: Clock,
        actionType: 'filter',
        badge: (erp) => {
          const count = (erp.merchantOrders || []).filter((o: any) => o.status === 'PENDING').length;
          return count > 0 ? `${count}` : undefined;
        },
        targetConfig: { initialStatusFilter: 'PENDING' }
      },
      {
        id: 'orders-preparing',
        title: 'In Bakery Oven Production',
        subtitle: 'Batches currently being rolled and baked',
        icon: Layers,
        actionType: 'filter',
        targetConfig: { initialStatusFilter: 'PREPARING' }
      },
      {
        id: 'orders-dispatched',
        title: 'Dispatched & Out for Delivery',
        subtitle: 'Van fleet dispatches en route to merchant stores',
        icon: Truck,
        actionType: 'filter',
        targetConfig: { initialStatusFilter: 'DISPATCHED' }
      },
      {
        id: 'orders-fcm-push',
        title: 'FCM Push Notifications Test',
        subtitle: 'Trigger push alert & chime across web and mobile',
        icon: Bell,
        actionType: 'modal',
        targetConfig: { testFCM: true }
      }
    ]
  },

  // 20. Barcode & Camera Scanner
  {
    id: 'barcode-scanner',
    number: 20,
    title: 'Barcode Scanner & Tracking',
    shortTitle: 'Barcode Scanner',
    subtitle: 'Camera, EAN-13 & Stock Slips',
    description: 'Mobile and desktop camera scanner, EAN-13 & UPC barcode validation, live stock inventory lookup, and barcode label sheet printing.',
    icon: Barcode,
    subcategories: [
      {
        id: 'scanner-camera',
        title: 'Interactive Camera Scanner',
        subtitle: 'Scan packaging barcodes via mobile or webcam',
        icon: Camera,
        actionType: 'modal',
        targetConfig: { openScanner: true }
      },
      {
        id: 'scanner-manual',
        title: 'Manual Barcode & SKU Lookup',
        subtitle: 'Search barcode numbers directly in bakery catalog',
        icon: Search,
        actionType: 'view',
        targetConfig: { mode: 'manual' }
      },
      {
        id: 'scanner-print-sheet',
        title: 'Print South African Barcode Sheets',
        subtitle: 'Generate printable barcode labels for retail packaging',
        icon: Printer,
        actionType: 'modal',
        targetConfig: { printLabels: true }
      },
      {
        id: 'scanner-audit',
        title: 'Barcode Stock Movement Logs',
        subtitle: 'Audit trail of all scanned stock movements',
        icon: CheckCircle2,
        actionType: 'view',
        targetConfig: { view: 'audit' }
      }
    ]
  },

  // 21. Point of Sale (POS) & Counter Till
  {
    id: 'pos',
    number: 21,
    title: 'Point of Sale (POS) & Counter Till',
    shortTitle: 'POS & Counter Till',
    subtitle: 'Cash Register, Quick Scan & Thermal Slips',
    description: 'Fast walk-in counter sales, product barcode scanning, cash drawer float management, change calculation, and instant thermal receipt printing.',
    icon: Store,
    badge: (ctx) => {
      const activeSession = (ctx.posSessions || []).find((s) => s.status === 'OPEN');
      return activeSession ? 'TILL OPEN' : undefined;
    },
    subcategories: [
      {
        id: 'pos-register',
        title: 'Active Sales Register',
        subtitle: 'Product catalog picker, live cart & checkout',
        icon: Store,
        actionType: 'view',
        targetConfig: { tab: 'till' }
      },
      {
        id: 'pos-scan',
        title: 'Quick Barcode Scanner',
        subtitle: 'Scan product packaging directly into cart',
        icon: Barcode,
        actionType: 'modal',
        targetConfig: { openScanner: true }
      },
      {
        id: 'pos-receipts',
        title: 'Sales Receipts & Slips',
        subtitle: 'Reprint thermal receipts and handle refunds',
        icon: Receipt,
        actionType: 'view',
        targetConfig: { tab: 'history' }
      },
      {
        id: 'pos-session',
        title: 'Till Float & Z-Report',
        subtitle: 'Open morning float and close day register balance',
        icon: Clock,
        actionType: 'view',
        targetConfig: { tab: 'session' }
      }
    ]
  },

  // 22. Factory Production Line & Bakery Runs
  {
    id: 'production-line',
    number: 22,
    title: 'Factory Production Lines',
    shortTitle: 'Production Lines',
    subtitle: 'Dough Sheeting, Samosa Folding & Griddles',
    description: 'Supervise bakery factory machinery, dough lamination runs, samosa folding lines, bill of materials (BOM), QC thickness checks, and finished goods stock transfer.',
    icon: Factory,
    badge: (ctx) => {
      const activeBatches = (ctx.productionBatches || []).filter((b) => b.status !== 'COMPLETED' && b.status !== 'CANCELLED');
      return activeBatches.length > 0 ? `${activeBatches.length} RUNS` : undefined;
    },
    subcategories: [
      {
        id: 'production-overview',
        title: 'Machinery & Line Status',
        subtitle: 'Pastry sheeter, folding lines & griddle operations',
        icon: Cpu,
        actionType: 'view',
        targetConfig: { tab: 'lines' }
      },
      {
        id: 'production-batches',
        title: 'Active Batch Work Orders',
        subtitle: 'Track dough mixing, lamination, and packaging runs',
        icon: Layers,
        actionType: 'view',
        targetConfig: { tab: 'batches' }
      },
      {
        id: 'production-schedule',
        title: 'Schedule New Batch Run',
        subtitle: 'Assign recipe BOM, line capacity, and shift supervisor',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { openNewBatch: true }
      },
      {
        id: 'production-yield',
        title: 'Completed Yield & Lot Archive',
        subtitle: 'Finished goods stock receipts and carton barcode labels',
        icon: CheckCircle2,
        actionType: 'view',
        targetConfig: { tab: 'completed' }
      }
    ]
  },

  // 23. Merchant Hours & MOQ Controls
  {
    id: 'merchant-controls',
    number: 23,
    title: 'Ordering Windows & MOQ',
    shortTitle: 'Ordering & MOQ',
    subtitle: 'Ordering Windows, Cutoff & MOQ',
    description: 'Keep portal sign-in open 24/7 while setting daily order submission windows, next-day delivery cutoffs, global/product MOQs, and per-merchant overrides.',
    icon: SlidersHorizontal,
    badge: (ctx) => {
      const settings = ctx.merchantSettings;
      if (settings?.manualLockdown) return 'ORDERS PAUSED';
      const access = checkMerchantPortalAccess(settings, null, new Date(), 'order');
      if (settings?.enforceLoginHours) {
        return access.orderingAllowed ? 'ORDERS OPEN' : 'WINDOW CLOSED';
      }
      if (settings?.enforceNextDayCutoff) return `CUTOFF ${settings.nextDayCutoffTime || '14:00'}`;
      if (settings?.enforceMoq) return 'MOQ ACTIVE';
      return 'PORTAL 24/7';
    },
    subcategories: [
      {
        id: 'merchant-hours-schedule',
        title: 'Ordering Window & Next-Day Cutoff',
        subtitle: '24/7 portal access, daily order submission times & next-day delivery cutoff',
        icon: Clock,
        actionType: 'tab',
        badge: (ctx) =>
          ctx.merchantSettings?.enforceLoginHours || ctx.merchantSettings?.enforceNextDayCutoff
            ? 'ACTIVE'
            : 'OPEN 24/7',
        targetConfig: { initialTab: 'hours' }
      },
      {
        id: 'merchant-global-moq',
        title: 'Global MOQ Rules',
        subtitle: 'Minimum total packs, per-line quantities & minimum spend',
        icon: Scale,
        actionType: 'tab',
        badge: (ctx) => (ctx.merchantSettings?.enforceMoq ? 'ACTIVE' : 'OFF'),
        targetConfig: { initialTab: 'moq' }
      },
      {
        id: 'merchant-product-moq',
        title: 'Product Catalog MOQs',
        subtitle: 'Assign minimum pack quantities directly on live bakery SKUs',
        icon: Package,
        actionType: 'tab',
        badge: (ctx) => `${(ctx.products || []).filter((p) => (p.moq || 0) > 0).length} SKUs`,
        targetConfig: { initialTab: 'products' }
      },
      {
        id: 'merchant-account-overrides',
        title: 'Merchant VIP & Custom Overrides',
        subtitle: '24/7 VIP ordering bypass, custom windows & account MOQs',
        icon: Store,
        actionType: 'tab',
        badge: (ctx) => `${(ctx.users || []).filter((u) => u.role === 'merchant').length} hubs`,
        targetConfig: { initialTab: 'merchants' }
      }
    ]
  },

  // 24. Refunds & Credit Notes
  {
    id: 'credit-notes',
    number: 24,
    title: 'Refunds & Credit Notes',
    shortTitle: 'Refunds & Credits',
    subtitle: 'Linked Returns, AR Credits & Payouts',
    description: 'Issue SARS-compliant credit notes and direct refunds linked to Tax Invoices, Merchant Orders, POS Receipts, Inventory Stock, and General Ledger.',
    icon: RotateCcw,
    badge: (ctx) => {
      const active = (ctx.creditNotes || []).filter((c) => c.status !== 'Voided');
      return active.length > 0 ? `${active.length} active` : undefined;
    },
    subcategories: [
      {
        id: 'all-credit-notes',
        title: 'All Credit Notes & Refunds',
        subtitle: 'Full audit ledger of issued credits, refunds, and linked sources',
        icon: RotateCcw,
        actionType: 'view',
        badge: (ctx) => {
          const c = (ctx.creditNotes || []).filter((n) => n.status !== 'Voided').length;
          return `${c}`;
        },
        targetConfig: { initialFilter: 'ALL' }
      },
      {
        id: 'issue-credit-note',
        title: 'Issue Credit Note / Refund',
        subtitle: 'Create from Tax Invoice, Merchant Order, POS Receipt, or Customer Account',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      },
      {
        id: 'direct-refunds',
        title: 'Cash, EFT & Card Refunds',
        subtitle: 'Direct refund payouts synced with bank, petty cash, and GL',
        icon: Wallet,
        actionType: 'filter',
        badge: (ctx) => {
          const c = (ctx.creditNotes || []).filter((n) => n.type === 'REFUND' && n.status !== 'Voided').length;
          return c > 0 ? `${c} paid` : undefined;
        },
        targetConfig: { initialFilter: 'REFUND' }
      },
      {
        id: 'applied-credits',
        title: 'Credits Applied to Invoices',
        subtitle: 'Credit notes reducing Accounts Receivable invoice balances',
        icon: FileText,
        actionType: 'filter',
        badge: (ctx) => {
          const c = (ctx.creditNotes || []).filter((n) => n.status === 'Applied').length;
          return c > 0 ? `${c} applied` : undefined;
        },
        targetConfig: { initialFilter: 'APPLIED' }
      },
      {
        id: 'stock-returns',
        title: 'Restocked Sales Returns',
        subtitle: 'Returned bakery stock automatically credited back into inventory',
        icon: Package,
        actionType: 'filter',
        badge: (ctx) => {
          const c = (ctx.creditNotes || []).filter((n) => n.restocked && n.status !== 'Voided').length;
          return c > 0 ? `${c} returns` : undefined;
        },
        targetConfig: { initialFilter: 'RESTOCKED' }
      }
    ]
  },

  // 25. Customer Enquiries (Zero-Price Website Cart & Trade Enquiries)
  {
    id: 'enquiries',
    number: 25,
    title: 'Customer Enquiries',
    shortTitle: 'Enquiries',
    subtitle: 'Website Cart & Trade Enquiries (No Prices)',
    description: 'Review incoming product cart enquiries from Restaurants, Retailers, Home Businesses, Businesses, and Individuals with live ERP MOQ checks and Frozen Retail Distribution flags — strictly zero prices.',
    icon: Inbox,
    badge: (ctx) => {
      const freshCount = (ctx.enquiries || []).filter((e) => e.status === 'NEW').length;
      if (freshCount > 0) return `${freshCount} new`;
      const total = (ctx.enquiries || []).length;
      return total > 0 ? `${total} logged` : undefined;
    },
    subcategories: [
      {
        id: 'all-enquiries',
        title: 'All Customer Enquiries',
        subtitle: 'Complete inbox of website cart and trade product enquiries (zero prices)',
        icon: Inbox,
        actionType: 'view',
        badge: (ctx) => `${(ctx.enquiries || []).length}`,
        targetConfig: { initialFilter: 'ALL' }
      },
      {
        id: 'new-enquiries',
        title: 'New / Unread Enquiries',
        subtitle: 'Fresh incoming enquiries awaiting sales team contact',
        icon: Clock,
        actionType: 'filter',
        badge: (ctx) => {
          const c = (ctx.enquiries || []).filter((e) => e.status === 'NEW').length;
          return c > 0 ? `${c} new` : undefined;
        },
        targetConfig: { initialFilter: 'NEW' }
      },
      {
        id: 'wholesale-moq-enquiries',
        title: 'Wholesale MOQ Met',
        subtitle: 'Enquiries meeting your live ERP wholesale MOQ thresholds',
        icon: CheckCircle2,
        actionType: 'filter',
        badge: (ctx) => {
          const c = (ctx.enquiries || []).filter((e) => e.moqStatus === 'WHOLESALE_MOQ_MET').length;
          return c > 0 ? `${c}` : undefined;
        },
        targetConfig: { initialFilter: 'WHOLESALE_MOQ' }
      },
      {
        id: 'below-moq-retail-enquiries',
        title: 'Below MOQ (Sub MOQ Pricing)',
        subtitle: 'Smaller-quantity enquiries applicable to Sub MOQ pricing',
        icon: AlertTriangle,
        actionType: 'filter',
        badge: (ctx) => {
          const c = (ctx.enquiries || []).filter((e) => e.moqStatus === 'BELOW_MOQ_RETAIL_PRICING').length;
          return c > 0 ? `${c}` : undefined;
        },
        targetConfig: { initialFilter: 'RETAIL_BELOW_MOQ' }
      },
      {
        id: 'frozen-retail-enquiries',
        title: 'Frozen Retail Distribution Enquiries',
        subtitle: 'Retailers and distributors requesting frozen barcoded cold-chain stock',
        icon: Snowflake,
        actionType: 'filter',
        badge: (ctx) => {
          const c = (ctx.enquiries || []).filter(
            (e) =>
              e.preferredSupplyFormat === 'Frozen (Retail Distribution)' ||
              e.preferredSupplyFormat === 'Both / Mixed' ||
              e.items.some((i) => i.supplyFormat === 'Frozen (Retail Distribution)')
          ).length;
          return c > 0 ? `${c}` : undefined;
        },
        targetConfig: { initialFilter: 'FROZEN_RETAIL' }
      },
      {
        id: 'log-manual-enquiry',
        title: 'Log Manual Enquiry',
        subtitle: 'Capture a phone, email, or walk-in enquiry without pricing',
        icon: Plus,
        actionType: 'modal',
        targetConfig: { initialOpenCreate: true }
      }
    ]
  },

  // 26. Worker QR Clock-In & Monthly Attendance Reports (South African Time)
  {
    id: 'attendance',
    number: 26,
    title: 'Worker QR Clock-In & Attendance',
    shortTitle: 'QR Clock-In',
    subtitle: 'QR Codes, SAST Shifts & Monthly Reports',
    description: 'Two dedicated QR codes for Worker Clock-In and Clock-Out using Employee IDs and South African time (SAST), with instant Owner push alerts and monthly reports.',
    icon: QrCode,
    badge: (ctx) => {
      const onShift = (ctx.attendanceRecords || []).filter((r) => r.status === 'CLOCKED_IN').length;
      if (onShift > 0) return `${onShift} on shift`;
      const total = (ctx.attendanceRecords || []).length;
      return total > 0 ? `${total} shifts` : '2 QR codes';
    },
    subcategories: [
      {
        id: 'live-register',
        title: 'Live Shift Register (SAST)',
        subtitle: 'See who is currently clocked in and inspect shift history',
        icon: Clock,
        actionType: 'tab',
        badge: (ctx) => {
          const onShift = (ctx.attendanceRecords || []).filter((r) => r.status === 'CLOCKED_IN').length;
          return onShift > 0 ? `${onShift} live` : undefined;
        },
        targetConfig: { initialTab: 'live-register' }
      },
      {
        id: 'qr-codes',
        title: 'Clock-In & Clock-Out QR Posters',
        subtitle: 'Two scannable QR codes (In & Out) with PNG download & A4 print',
        icon: QrCode,
        actionType: 'tab',
        badge: () => '2 QRs',
        targetConfig: { initialTab: 'qr-codes' }
      },
      {
        id: 'monthly-reports',
        title: 'Owner Monthly Reports',
        subtitle: 'SAST monthly hours, SA BCEA overtime, CSV export, PDF print & owner push',
        icon: BarChart3,
        actionType: 'tab',
        badge: () => 'SAST',
        targetConfig: { initialTab: 'monthly-reports' }
      }
    ]
  },

  // 27. Merchant Portal User Guide & Downloadable Training Pack
  {
    id: 'merchant-guide',
    number: 27,
    title: 'Merchant User Guide',
    shortTitle: 'Merchant Guide',
    subtitle: 'Step-by-Step Manual & Downloads',
    description: 'Complete step-by-step operating manual for merchants covering login, phone app install, Fresh & Frozen ordering, order tracking, digital PODs, invoices, reports, and push alerts — ready to personalize and download as PDF, Word, HTML, or WhatsApp intro.',
    icon: BookOpen,
    badge: () => 'PDF · DOC · HTML',
    subcategories: [
      {
        id: 'complete-manual',
        title: 'Complete Manual (Accounts Team + Staff)',
        subtitle: 'Full 12-chapter master guide covering every single screen, tab, and button',
        icon: BookOpen,
        actionType: 'view',
        badge: () => '12 chapters',
        targetConfig: { initialEdition: 'complete' }
      },
      {
        id: 'accounts-edition',
        title: 'Accounts Team Edition',
        subtitle: 'Tailored guide for store accounts teams & finance managers (ordering, billing, payments & reports)',
        icon: ShieldCheck,
        actionType: 'view',
        badge: () => 'Accounts',
        targetConfig: { initialEdition: 'ceo' }
      },
      {
        id: 'staff-edition',
        title: 'Staff Ordering Edition',
        subtitle: 'Clean staff-only handbook for login, ordering, live tracking & order alerts',
        icon: ShoppingBag,
        actionType: 'view',
        badge: () => 'Staff',
        targetConfig: { initialEdition: 'staff' }
      },
      {
        id: 'download-pack',
        title: 'Personalize & Download Pack',
        subtitle: 'Pick a merchant store, include handover box & export PDF, Word (.doc), HTML or WhatsApp',
        icon: Download,
        actionType: 'view',
        badge: () => 'Send',
        targetConfig: { initialEdition: 'complete', initialFocusDownload: true }
      }
    ]
  },

  // 28. Merchant Payment Approvals & Proof of Payment Verification
  {
    id: 'payment-approvals',
    number: 28,
    title: 'Merchant Payment Approvals',
    shortTitle: 'POP Approvals',
    subtitle: 'Verify POPs & Credit Invoices',
    description: 'Review merchant full and partial EFT payment submissions with Proof of Payment attachments. Invoices are only deducted once an Admin verifies funds and clicks Accept.',
    icon: ShieldCheck,
    badge: (ctx) => {
      const pending = (ctx.merchantPaymentSubmissions || []).filter((s) => s.status === 'PENDING').length;
      return pending > 0 ? `${pending} pending` : 'Verified';
    },
    subcategories: [
      {
        id: 'pending-approvals',
        title: 'Pending Verification Queue',
        subtitle: 'Inspect Proof of Payment uploads and approve before deducting invoice balances',
        icon: Clock,
        actionType: 'filter',
        badge: (ctx) => {
          const pending = (ctx.merchantPaymentSubmissions || []).filter((s) => s.status === 'PENDING').length;
          return pending > 0 ? `${pending} open` : undefined;
        },
        targetConfig: { initialStatusFilter: 'PENDING' }
      },
      {
        id: 'approved-payments',
        title: 'Approved & Credited POPs',
        subtitle: 'Audit trail of verified merchant payments already deducted from tax invoices',
        icon: CheckCircle2,
        actionType: 'filter',
        badge: (ctx) => {
          const approved = (ctx.merchantPaymentSubmissions || []).filter((s) => s.status === 'APPROVED').length;
          return approved > 0 ? `${approved}` : undefined;
        },
        targetConfig: { initialStatusFilter: 'APPROVED' }
      },
      {
        id: 'declined-payments',
        title: 'Declined Submissions',
        subtitle: 'Rejected or unverified POPs where invoice balances remained untouched',
        icon: AlertTriangle,
        actionType: 'filter',
        badge: (ctx) => {
          const rejected = (ctx.merchantPaymentSubmissions || []).filter((s) => s.status === 'REJECTED').length;
          return rejected > 0 ? `${rejected}` : undefined;
        },
        targetConfig: { initialStatusFilter: 'REJECTED' }
      },
      {
        id: 'all-submissions',
        title: 'All Merchant Payment Submissions',
        subtitle: 'Full submission log across all statuses with Proof of Payment viewer',
        icon: CreditCard,
        actionType: 'filter',
        targetConfig: { initialStatusFilter: 'ALL' }
      }
    ]
  },

  // 29. Live Downloadable Price Lists & Special Rates Generator
  {
    id: 'price-lists',
    number: 29,
    title: 'Price Lists & Special Rates',
    shortTitle: 'Price Lists',
    subtitle: 'Wholesale, Sub MOQ & Contract Sheets',
    description: 'Auto-updating downloadable wholesale, Sub MOQ, and merchant special-rate price sheets with custom transferable notes in PDF, Excel CSV, Word, HTML, and WhatsApp formats — always synced with live ERP prices.',
    icon: Tag,
    badge: () => 'PDF · CSV · DOC',
    subcategories: [
      {
        id: 'standard-price-list',
        title: 'Standard Wholesale Price List',
        subtitle: 'Live master wholesale price sheet auto-synced to current catalog & variant rates',
        icon: FileSpreadsheet,
        actionType: 'tab',
        badge: (ctx) => `${ctx.products.length} items`,
        targetConfig: { initialTab: 'standard' }
      },
      {
        id: 'retail-price-list',
        title: 'Sub MOQ Price List',
        subtitle: 'Sub MOQ price sheet synced live with product Sub MOQ prices and transferable notes',
        icon: Store,
        actionType: 'tab',
        badge: () => 'Sub MOQ',
        targetConfig: { initialTab: 'retail' }
      },
      {
        id: 'combined-price-list',
        title: 'Wholesale & Sub MOQ (Combined)',
        subtitle: 'One side-by-side Admin-only price sheet showing both wholesale and Sub MOQ prices',
        icon: Layers,
        actionType: 'tab',
        badge: () => 'Admin Only',
        targetConfig: { initialTab: 'combined' }
      },
      {
        id: 'special-rates-list',
        title: 'Special Rates Price List',
        subtitle: 'Generate a personalized contract price list showing custom merchant rates & savings',
        icon: Percent,
        actionType: 'tab',
        badge: () => 'Contract',
        targetConfig: { initialTab: 'special' }
      },
      {
        id: 'quick-price-editor',
        title: 'Live Quick Price Updater',
        subtitle: 'Update wholesale, Sub MOQ, or merchant special prices and refresh all downloadable lists immediately',
        icon: SlidersHorizontal,
        actionType: 'tab',
        badge: () => 'Live Sync',
        targetConfig: { initialTab: 'quick-edit' }
      }
    ]
  }
];
