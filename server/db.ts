import fs from 'fs';
import path from 'path';
import type { ERPDatabase, User, CompanySettings, Customer } from '../src/types/erp.js';
import { DEFAULT_MERCHANT_PORTAL_SETTINGS } from '../src/utils/merchantRules.js';
import { hashPassword } from './password.js';

const IS_VERCEL = Boolean(process.env.VERCEL);
const BUNDLED_DB_FILE = path.resolve(process.cwd(), 'data', 'erp-database.json');
const DATA_DIR = IS_VERCEL ? path.resolve('/tmp', 'savoure-data') : path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'erp-database.json');

// Clean production baseline: Savouré Luxury Artisanal Brand
export const CLEAN_COMPANY: CompanySettings = {
  companyName: 'Savouré (Pty) Ltd',
  tradingName: 'Savouré - A Taste of Tradition',
  registrationNumber: '',
  vatNumber: '',
  address: 'Unit 4, Tradition Square, 18 Artisanal Way, Sandton, Johannesburg, 2196',
  phone: '061 364 5712',
  email: 'info@savoure.co.za',
  currency: 'R',
  vatRate: 0,
  bankName: 'First National Bank (FNB)',
  accountHolder: 'Savouré (Pty) Ltd',
  accountNumber: '62983104821',
  branchCode: '250655',
  swiftCode: 'FIRNZAJJ',
  defaultPaymentTerms: 'Strictly 30 days from invoice date. Please use your invoice number as EFT payment reference.',
  pinCode: '',
  logoUrl: '/images/savoure/savoure-logo.png',
};

const initialMasterPassword = (process.env.MASTER_ADMIN_INITIAL_PASSWORD || '').trim();

export const MASTER_ADMIN_USER: User = {
  id: 'usr_master_savoure',
  name: 'Master Admin',
  email: 'admin@savoure.co.za',
  password: initialMasterPassword ? hashPassword(initialMasterPassword) : '',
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

export const CLEAN_USERS: User[] = [MASTER_ADMIN_USER];

export function getCleanEmptyDatabase(): ERPDatabase {
  return {
    users: [MASTER_ADMIN_USER],
    company: CLEAN_COMPANY,
    merchantSettings: { ...DEFAULT_MERCHANT_PORTAL_SETTINGS },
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
    lastUpdated: new Date().toISOString(),
  };
}

export function getDatabase(): ERPDatabase {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      if (IS_VERCEL && fs.existsSync(BUNDLED_DB_FILE)) {
        fs.copyFileSync(BUNDLED_DB_FILE, DB_FILE);
      } else {
        const initialDb = getCleanEmptyDatabase();
        fs.writeFileSync(DB_FILE, JSON.stringify(initialDb, null, 2), 'utf-8');
        return initialDb;
      }
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as ERPDatabase;

    // Preserve all existing users and credentials; never overwrite stored passwords on read
    let modified = false;
    if (!Array.isArray(parsed.users)) {
      parsed.users = [];
      modified = true;
    }

    // Filter out dummy/demo test users
    const filteredUsers = parsed.users.filter(
      (u) =>
        u.email.toLowerCase() !== 'test@test.com' &&
        u.email.toLowerCase() !== 'rookshanal@icloud.com' &&
        u.id !== 'usr_1791911737847'
    );
    if (filteredUsers.length !== parsed.users.length) {
      parsed.users = filteredUsers;
      modified = true;
    }

    // Ensure existing admin account remains active with super_admin role WITHOUT overwriting its stored password
    const masterIndex = parsed.users.findIndex(
      (u) => u.email.toLowerCase() === 'admin@savoure.co.za'
    );

    if (masterIndex === -1 && parsed.users.length === 0 && initialMasterPassword) {
      parsed.users.unshift({ ...MASTER_ADMIN_USER });
      modified = true;
    } else if (masterIndex !== -1) {
      if (parsed.users[masterIndex].status !== 'active' || parsed.users[masterIndex].role !== 'super_admin') {
        parsed.users[masterIndex].status = 'active';
        parsed.users[masterIndex].role = 'super_admin';
        parsed.users[masterIndex].permissions = {
          ...MASTER_ADMIN_USER.permissions,
          ...(parsed.users[masterIndex].permissions || {}),
        };
        modified = true;
      }
    }

    if (modified) {
      saveDatabase(parsed);
    }

    return parsed;
  } catch (err) {
    console.error('Error reading database file:', err);
    return getCleanEmptyDatabase();
  }
}

export function saveDatabase(db: ERPDatabase): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    db.lastUpdated = new Date().toISOString();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing database file:', err);
  }
}

export function purgeAllFakeData(): ERPDatabase {
  const current = getDatabase();
  const purgedDb: ERPDatabase = {
    ...getCleanEmptyDatabase(),
    users: current.users.filter((u) => u.role === 'super_admin' || u.email.toLowerCase() === 'admin@savoure.co.za'),
    company: current.company || CLEAN_COMPANY,
    merchantSettings: current.merchantSettings || { ...DEFAULT_MERCHANT_PORTAL_SETTINGS },
    lastUpdated: new Date().toISOString(),
  };
  saveDatabase(purgedDb);
  return purgedDb;
}
