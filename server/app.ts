import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getDatabase, saveDatabase } from './db.js';
import type {
  User,
  CompanySettings,
  Customer,
  Product,
  Invoice,
  DeliveryNote,
  Quotation,
  Payment,
  Lead,
  CommunicationLog,
  ERPDatabase
} from '../src/types/erp.js';
import { checkMerchantPortalAccess, normalizeMerchantSettings } from '../src/utils/merchantRules.js';

const app = express();
app.set('trust proxy', 1);

// ----------------------------------------------------
// Security Primitives: Password Hashing & Signed Tokens
// ----------------------------------------------------
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function timingSafeCompareText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyPassword(plain: string, stored?: string): { valid: boolean; needsRehash: boolean } {
  if (!plain || !stored) return { valid: false, needsRehash: false };
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const [, salt, hashHex] = parts;
    const derived = crypto.scryptSync(plain, salt, 64);
    const storedBuf = Buffer.from(hashHex, 'hex');
    if (derived.length !== storedBuf.length) return { valid: false, needsRehash: false };
    return { valid: crypto.timingSafeEqual(derived, storedBuf), needsRehash: false };
  }
  // Legacy plaintext record support: exact timing-safe comparison and immediate rehash on match
  const matched = timingSafeCompareText(plain, stored);
  return { valid: matched, needsRehash: matched };
}

interface SessionPayload {
  uid: string;
  email: string;
  role: User['role'];
  exp: number;
}

function issueSessionToken(user: User): string {
  const payload: SessionPayload = {
    uid: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  if (!timingSafeCompareText(sig, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.uid || !payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function getAuthenticatedUser(req: Request): User | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) return null;
  const db = getDatabase();
  const user = db.users.find((u) => u.id === payload.uid && u.status !== 'inactive');
  return user || null;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  (req as any).authUser = user;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  if (user.role !== 'super_admin' && !user.permissions?.manageUsers) {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  (req as any).authUser = user;
  next();
}

function stripSensitiveFromCompany(company: CompanySettings): CompanySettings {
  const { pinCode: _pin, ...rest } = company || ({} as CompanySettings);
  return { ...rest, pinCode: '' };
}

function stripSensitiveFromDb(db: ERPDatabase): ERPDatabase {
  return {
    ...db,
    company: stripSensitiveFromCompany(db.company),
    users: (db.users || []).map(({ password: _pw, ...u }) => u),
  };
}

function isInitialSetupRequired(db: ERPDatabase): boolean {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return false;
  }
  const hasClaimedAdmin = (db.users || []).some(
    (u) => u.role === 'super_admin' && u.status !== 'inactive' && Boolean(u.password && u.password.trim())
  );
  return !hasClaimedAdmin;
}

// Strict Origin-Checked CORS (never wildcard '*' on authenticated endpoints)
app.use((req: Request, res: Response, next) => {
  const origin = req.headers.origin;
  if (origin) {
    const allowedFromEnv = (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    let isAllowed = allowedFromEnv.includes(origin);
    if (!isAllowed && reqHost) {
      try {
        const parsedOrigin = new URL(origin);
        if (parsedOrigin.host === reqHost) {
          isAllowed = true;
        }
      } catch {}
    }
    if (isAllowed) {
      res.header('Access-Control-Allow-Origin', origin);
      res.header('Vary', 'Origin');
      res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    }
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Helper to generate sequential IDs e.g. INV-2026-0004
function generateSequentialCode(prefix: string, count: number): string {
  const year = new Date().getFullYear();
  const seq = String(count + 1).padStart(4, '0');
  return `${prefix}-${year}-${seq}`;
}

// ----------------------------------------------------
// Authentication & User Management Routes
// ----------------------------------------------------
app.get('/api/auth/setup-status', (_req: Request, res: Response) => {
  const db = getDatabase();
  const envPasscodeActive = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
  return res.json({
    requiresSetup: isInitialSetupRequired(db),
    envPasscodeActive,
  });
});

app.post('/api/auth/register-initial-admin', (req: Request, res: Response) => {
  const db = getDatabase();
  if (!isInitialSetupRequired(db)) {
    return res.status(403).json({
      error: 'Administrator account is already configured. Please sign in normally.',
    });
  }

  const { name, email, password } = req.body || {};
  const cleanPassword = String(password || '').trim();
  const cleanEmail = String(email || 'admin@savoure.co.za').trim().toLowerCase();
  const cleanName = String(name || 'Master Admin').trim();

  if (!cleanPassword || cleanPassword.length < 8) {
    return res.status(400).json({ error: 'Please choose an administrator password of at least 8 characters.' });
  }

  const passwordHash = hashPassword(cleanPassword);
  const existingMasterIdx = db.users.findIndex(
    (u) => u.email.toLowerCase() === 'admin@savoure.co.za' || u.role === 'super_admin'
  );

  let superAdmin: User;
  if (existingMasterIdx >= 0) {
    db.users[existingMasterIdx] = {
      ...db.users[existingMasterIdx],
      name: cleanName || db.users[existingMasterIdx].name,
      email: cleanEmail || db.users[existingMasterIdx].email,
      username: db.users[existingMasterIdx].username || 'admin',
      password: passwordHash,
      role: 'super_admin',
      status: 'active',
      lastLogin: new Date().toISOString(),
    };
    superAdmin = db.users[existingMasterIdx];
  } else {
    superAdmin = {
      id: 'usr_' + Date.now(),
      name: cleanName,
      email: cleanEmail,
      username: 'admin',
      password: passwordHash,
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
        stock: true,
        payroll: true,
        accounting: true,
        merchants: true,
        merchantControls: true,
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
    db.users.unshift(superAdmin);
  }

  saveDatabase(db);
  const { password: _, ...safeUser } = superAdmin;
  return res.status(201).json({ success: true, user: safeUser, token: issueSessionToken(superAdmin) });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body || {};
  const db = getDatabase();
  const cleanEmail = String(email || '').toLowerCase().trim();
  const cleanPassword = String(password || '').trim();

  if (!cleanEmail || !cleanPassword) {
    return res.status(400).json({ error: 'Username/email and password are required.' });
  }

  if (!db.loginLogs) {
    db.loginLogs = [];
  }

  let user = db.users.find(
    (u) =>
      u.email.toLowerCase() === cleanEmail ||
      (u.username && u.username.toLowerCase() === cleanEmail) ||
      (cleanEmail === 'admin' && u.email.toLowerCase() === 'admin@savoure.co.za')
  );

  // Environment-configured ADMIN_PASSCODE overrides claimed fallback for the Master Admin
  const envAdminPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const isMasterLoginAttempt =
    cleanEmail === 'admin@savoure.co.za' ||
    cleanEmail === 'admin' ||
    (user && user.role === 'super_admin' && user.id === 'usr_master_savoure');

  if (isMasterLoginAttempt && !envAdminPasscode && (!user || !user.password)) {
    return res.status(409).json({
      requiresSetup: true,
      error: 'Administrator password has not been claimed yet. Please complete first-time setup.',
    });
  }

  if (!user) {
    db.loginLogs.unshift({
      id: 'log_' + Date.now(),
      userId: 'unknown',
      userName: cleanEmail || 'Unknown User',
      userEmail: cleanEmail,
      action: 'LOGIN',
      status: 'FAILED',
      timestamp: new Date().toISOString(),
      device: req.headers['user-agent'] || 'Web Browser',
      details: 'Failed login: User account not found',
    });
    saveDatabase(db);
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  if (user.status === 'inactive') {
    db.loginLogs.unshift({
      id: 'log_' + Date.now(),
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      action: 'LOGIN',
      status: 'FAILED',
      timestamp: new Date().toISOString(),
      device: req.headers['user-agent'] || 'Web Browser',
      details: 'Login blocked: Account is inactive/suspended',
    });
    saveDatabase(db);
    return res.status(403).json({ error: 'This user account has been disabled by an administrator.' });
  }

  let passwordValid = false;
  if (isMasterLoginAttempt && envAdminPasscode) {
    passwordValid = timingSafeCompareText(cleanPassword, envAdminPasscode);
  } else {
    const check = verifyPassword(cleanPassword, user.password);
    passwordValid = check.valid;
    if (check.valid && check.needsRehash) {
      user.password = hashPassword(cleanPassword);
    }
  }

  if (!passwordValid) {
    db.loginLogs.unshift({
      id: 'log_' + Date.now(),
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      action: 'LOGIN',
      status: 'FAILED',
      timestamp: new Date().toISOString(),
      device: req.headers['user-agent'] || 'Web Browser',
      details: 'Failed login: Incorrect password provided',
    });
    saveDatabase(db);
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  user.lastLogin = new Date().toISOString();
  db.loginLogs.unshift({
    id: 'log_' + Date.now(),
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    action: 'LOGIN',
    status: 'SUCCESS',
    timestamp: new Date().toISOString(),
    device: req.headers['user-agent'] || 'Web Browser',
    details: 'User authenticated successfully',
  });
  saveDatabase(db);

  const { password: _, ...safeUser } = user;
  return res.json({ success: true, user: safeUser, token: issueSessionToken(user) });
});

app.get('/api/users', requireAdmin, (_req: Request, res: Response) => {
  const db = getDatabase();
  const safeUsers = db.users.map(({ password: _, ...rest }) => rest);
  res.json(safeUsers);
});

app.post('/api/users', requireAdmin, (req: Request, res: Response) => {
  const {
    name,
    email,
    username,
    password,
    role,
    permissions,
    status,
    branch,
    merchantStoreName,
    merchantPhone,
    bypassLoginHours,
    allowedLoginStart,
    allowedLoginEnd,
    customMoqUnits,
    customMinOrderValue,
  } = req.body;
  if (!name || !email) {
    return res.status(400).json({ error: 'Name and email are required.' });
  }

  const db = getDatabase();
  const existing = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim());
  if (existing) {
    return res.status(400).json({ error: 'User with this email already exists.' });
  }

  const defaultPerms = role === 'super_admin' ? {
    manageUsers: true,
    invoices: true,
    deliveryNotes: true,
    quotations: true,
    payments: true,
    customers: true,
    catalog: true,
    stock: true,
    payroll: true,
    accounting: true,
    merchants: true,
    merchantControls: true,
    reports: true,
    crmLeads: true,
    databaseExplorer: true,
    companySettings: true,
  } : role === 'merchant' ? {
    manageUsers: false,
    invoices: true,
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
    manageUsers: false,
    invoices: true,
    deliveryNotes: true,
    quotations: true,
    payments: true,
    customers: true,
    catalog: true,
    reports: false,
    crmLeads: false,
    databaseExplorer: false,
    companySettings: false,
  };

  if (!password || String(password).trim().length < 6) {
    return res.status(400).json({ error: 'A password of at least 6 characters is required.' });
  }

  const newUser: User = {
    id: 'usr_' + Date.now(),
    name,
    email: email.trim().toLowerCase(),
    username: username ? username.trim().toLowerCase() : undefined,
    password: hashPassword(String(password).trim()),
    role: role || 'sales',
    permissions: permissions || defaultPerms,
    status: status || 'active',
    branch: branch || undefined,
    merchantStoreName: merchantStoreName || undefined,
    merchantPhone: merchantPhone || undefined,
    bypassLoginHours: bypassLoginHours !== undefined ? Boolean(bypassLoginHours) : undefined,
    allowedLoginStart: allowedLoginStart || undefined,
    allowedLoginEnd: allowedLoginEnd || undefined,
    customMoqUnits: customMoqUnits !== undefined ? Number(customMoqUnits) : undefined,
    customMinOrderValue: customMinOrderValue !== undefined ? Number(customMinOrderValue) : undefined,
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  saveDatabase(db);

  const { password: _, ...safeUser } = newUser;
  res.status(201).json(safeUser);
});

app.put('/api/users/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.users.findIndex((u) => u.id === id);

  if (index === -1) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const current = db.users[index];
  const {
    name,
    email,
    username,
    password,
    role,
    permissions,
    status,
    branch,
    merchantStoreName,
    merchantPhone,
    bypassLoginHours,
    allowedLoginStart,
    allowedLoginEnd,
    customMoqUnits,
    customMinOrderValue,
  } = req.body;

  db.users[index] = {
    ...current,
    name: name !== undefined ? name : current.name,
    email: email !== undefined ? email.trim().toLowerCase() : current.email,
    username: username !== undefined ? (username ? username.trim().toLowerCase() : undefined) : current.username,
    password: password && String(password).trim() ? hashPassword(String(password).trim()) : current.password,
    role: role !== undefined ? role : current.role,
    permissions: permissions !== undefined ? permissions : current.permissions,
    status: status !== undefined ? status : current.status,
    branch: branch !== undefined ? branch : current.branch,
    merchantStoreName: merchantStoreName !== undefined ? merchantStoreName : current.merchantStoreName,
    merchantPhone: merchantPhone !== undefined ? merchantPhone : current.merchantPhone,
    bypassLoginHours: bypassLoginHours !== undefined ? Boolean(bypassLoginHours) : current.bypassLoginHours,
    allowedLoginStart: allowedLoginStart !== undefined ? allowedLoginStart : current.allowedLoginStart,
    allowedLoginEnd: allowedLoginEnd !== undefined ? allowedLoginEnd : current.allowedLoginEnd,
    customMoqUnits: customMoqUnits !== undefined ? Number(customMoqUnits) : current.customMoqUnits,
    customMinOrderValue: customMinOrderValue !== undefined ? Number(customMinOrderValue) : current.customMinOrderValue,
  };

  saveDatabase(db);
  const { password: _, ...safeUser } = db.users[index];
  res.json(safeUser);
});

app.delete('/api/users/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }

  if (user.role === 'super_admin' && db.users.filter((u) => u.role === 'super_admin').length <= 1) {
    return res.status(400).json({ error: 'Cannot delete the sole Super Admin account.' });
  }

  db.users = db.users.filter((u) => u.id !== id);
  saveDatabase(db);
  res.json({ success: true, message: 'User deleted.' });
});

// ----------------------------------------------------
// Company Settings & Banking Routes
// ----------------------------------------------------
app.get('/api/company', requireAuth, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(stripSensitiveFromCompany(db.company));
});

app.put('/api/company', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  db.company = { ...db.company, ...req.body };
  saveDatabase(db);
  res.json(stripSensitiveFromCompany(db.company));
});

app.post('/api/company/verify-pin', requireAuth, (req: Request, res: Response) => {
  const { pin } = req.body || {};
  const db = getDatabase();
  const configuredPin = (db.company.pinCode || '').trim();
  if (!configuredPin) {
    return res.status(400).json({ verified: false, error: 'Security PIN has not been configured in Company Settings.' });
  }
  if (timingSafeCompareText(String(pin || ''), configuredPin)) {
    return res.json({ verified: true });
  }
  return res.status(401).json({ verified: false, error: 'Incorrect security PIN.' });
});

// ----------------------------------------------------
// Merchant Access Window & MOQ Rules
// ----------------------------------------------------
app.get('/api/merchant-settings', (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(normalizeMerchantSettings(db.merchantSettings));
});

app.put('/api/merchant-settings', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  db.merchantSettings = {
    ...normalizeMerchantSettings(db.merchantSettings),
    ...normalizeMerchantSettings({ ...db.merchantSettings, ...req.body }),
    updatedAt: new Date().toISOString(),
  };
  saveDatabase(db);
  res.json(db.merchantSettings);
});

// ----------------------------------------------------
// Customer & Multi-Branch Directory
// ----------------------------------------------------
app.get('/api/customers', requireAuth, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.customers);
});

app.post('/api/customers', requireAuth, (req: Request, res: Response) => {
  const db = getDatabase();
  const newCust: Customer = {
    id: 'cust_' + Date.now(),
    registeredName: req.body.registeredName,
    tradingName: req.body.tradingName || req.body.registeredName,
    accountCode: req.body.accountCode || `ACC-${String(db.customers.length + 1).padStart(3, '0')}`,
    registrationNumber: req.body.registrationNumber || '',
    vatNumber: req.body.vatNumber || '',
    primaryEmail: req.body.primaryEmail || '',
    primaryPhone: req.body.primaryPhone || '',
    primaryContact: req.body.primaryContact || '',
    creditLimit: Number(req.body.creditLimit) || 50000,
    paymentTermsDays: Number(req.body.paymentTermsDays) || 30,
    branches: req.body.branches || [],
    documents: req.body.documents || [],
    notes: req.body.notes || '',
    createdAt: new Date().toISOString(),
  };

  db.customers.unshift(newCust);
  saveDatabase(db);
  res.status(201).json(newCust);
});

app.put('/api/customers/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.customers.findIndex((c) => c.id === id);
  if (index === -1) return res.status(404).json({ error: 'Customer not found.' });

  db.customers[index] = { ...db.customers[index], ...req.body };
  saveDatabase(db);
  res.json(db.customers[index]);
});

app.delete('/api/customers/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.customers = db.customers.filter((c) => c.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Products / Catalog Routes
// ----------------------------------------------------
app.get('/api/products', (req: Request, res: Response) => {
  const db = getDatabase();
  const authed = getAuthenticatedUser(req);
  if (authed) {
    return res.json(db.products);
  }
  // Public unauthenticated view: published showcase products only, strictly zero prices
  const publicProducts = (db.products || [])
    .filter((p) => p && p.showcase !== false)
    .map(({ unitPrice: _up, costPrice: _cp, stockOnHand: _st, ...pub }) => pub);
  res.json(publicProducts);
});

app.get('/api/categories', (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.categories || []);
});

app.post('/api/categories', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const name = (req.body.name || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Category name is required.' });
  }
  db.categories = db.categories || [];
  if (db.categories.some((c) => c.toLowerCase() === name.toLowerCase())) {
    return res.status(400).json({ error: 'Category already exists.' });
  }
  db.categories.push(name);
  saveDatabase(db);
  res.status(201).json(db.categories);
});

app.delete('/api/categories', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const name = (req.body.name || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Category name is required.' });
  }
  db.categories = (db.categories || []).filter((c) => c.toLowerCase() !== name.toLowerCase());
  saveDatabase(db);
  res.json(db.categories);
});

app.post('/api/products', requireAdmin, (req: Request, res: Response) => {
  const db = getDatabase();
  const category = (req.body.category || '').trim() || (db.categories && db.categories[0]) || 'General';

  // Automatically remember newly created category if not in categories list
  if (category && db.categories && !db.categories.some((c) => c.toLowerCase() === category.toLowerCase())) {
    db.categories.push(category);
  }

  const newProduct: Product = {
    id: 'prod_' + Date.now(),
    sku: req.body.sku || `SKU-${String(db.products.length + 1).padStart(3, '0')}`,
    name: req.body.name,
    category,
    packSize: req.body.packSize || 'Single / Each',
    physicalSize: req.body.physicalSize || 'Standard',
    unitPrice: Number(req.body.unitPrice) || 0,
    costPrice: Number(req.body.costPrice) || 0,
    vatApplicable: req.body.vatApplicable !== undefined ? req.body.vatApplicable : true,
    stockOnHand: Number(req.body.stockOnHand) || 0,
    moq: req.body.moq !== undefined ? Math.max(0, Number(req.body.moq) || 0) : undefined,
  };

  db.products.unshift(newProduct);
  saveDatabase(db);
  res.status(201).json(newProduct);
});

app.put('/api/products/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.products.findIndex((p) => p.id === id);
  if (index === -1) return res.status(404).json({ error: 'Product not found.' });

  const category = req.body.category !== undefined ? req.body.category.trim() : db.products[index].category;
  if (category && db.categories && !db.categories.some((c) => c.toLowerCase() === category.toLowerCase())) {
    db.categories.push(category);
  }

  db.products[index] = { ...db.products[index], ...req.body, category };
  saveDatabase(db);
  res.json(db.products[index]);
});

app.delete('/api/products/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.products = db.products.filter((p) => p.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Tax Invoices & Credit Control Routes
// ----------------------------------------------------
app.get('/api/invoices', requireAuth, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.invoices);
});

app.post('/api/invoices', requireAuth, (req: Request, res: Response) => {
  const db = getDatabase();
  const invoiceNumber = req.body.invoiceNumber || generateSequentialCode('INV', db.invoices.length);

  const items = req.body.items || [];
  const subtotal = items.reduce((acc: number, item: any) => acc + (Number(item.subtotal) || 0), 0);
  const vatTotal = items.reduce((acc: number, item: any) => acc + (Number(item.vatAmount) || 0), 0);
  const discountTotal = items.reduce((acc: number, item: any) => {
    const raw = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
    const disc = raw * ((Number(item.discountPercent) || 0) / 100);
    return acc + disc;
  }, 0);
  const grandTotal = subtotal + vatTotal;
  const amountPaid = Number(req.body.amountPaid) || 0;
  const balanceDue = Math.max(0, grandTotal - amountPaid);

  let status = req.body.status || 'Draft';
  if (amountPaid >= grandTotal && grandTotal > 0) {
    status = 'Paid';
  } else if (amountPaid > 0 && amountPaid < grandTotal) {
    status = 'Partial';
  }

  const newInvoice: Invoice = {
    id: 'inv_' + Date.now(),
    invoiceNumber,
    customerId: req.body.customerId,
    customerName: req.body.customerName,
    customerTradingName: req.body.customerTradingName || req.body.customerName,
    branchId: req.body.branchId,
    branchName: req.body.branchName,
    deliveryAddress: req.body.deliveryAddress || '',
    customerVat: req.body.customerVat || '',
    issueDate: req.body.issueDate || new Date().toISOString().split('T')[0],
    dueDate: req.body.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    vatTotal: Math.round(vatTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    grandTotal: Math.round(grandTotal * 100) / 100,
    amountPaid: Math.round(amountPaid * 100) / 100,
    balanceDue: Math.round(balanceDue * 100) / 100,
    status,
    notes: req.body.notes || '',
    linkedDeliveryNoteId: req.body.linkedDeliveryNoteId,
    linkedQuotationId: req.body.linkedQuotationId,
    createdAt: new Date().toISOString(),
    createdBy: req.body.createdBy || 'System Admin',
  };

  // Check if user requested auto-generation of delivery note
  if (req.body.autoGenerateDeliveryNote) {
    const dnNumber = generateSequentialCode('DN', db.deliveryNotes.length);
    const newDn: DeliveryNote = {
      id: 'dn_' + Date.now(),
      deliveryNoteNumber: dnNumber,
      invoiceId: newInvoice.id,
      invoiceNumber: newInvoice.invoiceNumber,
      customerId: newInvoice.customerId,
      customerName: newInvoice.customerName,
      branchId: newInvoice.branchId,
      branchName: newInvoice.branchName || newInvoice.customerTradingName,
      deliveryAddress: newInvoice.deliveryAddress,
      recipientName: req.body.recipientName || '',
      recipientPhone: req.body.recipientPhone || '',
      driverName: req.body.driverName || 'Dispatch Driver',
      vehicleReg: req.body.vehicleReg || '',
      dispatchDate: new Date().toISOString(),
      specialInstructions: req.body.specialInstructions || 'Handle with care. Return delivery crates upon dropoff.',
      items: items.map((it: any) => ({
        id: 'dn_it_' + Math.random().toString(36).substring(2, 7),
        sku: it.sku,
        description: it.description,
        packSize: it.packSize,
        quantityOrdered: it.quantity,
        quantityDelivered: it.quantity,
      })),
      status: 'Draft',
      notes: `Linked to Tax Invoice ${newInvoice.invoiceNumber}`,
      createdAt: new Date().toISOString(),
    };
    db.deliveryNotes.unshift(newDn);
    newInvoice.linkedDeliveryNoteId = newDn.id;
  }

  db.invoices.unshift(newInvoice);
  saveDatabase(db);
  res.status(201).json(newInvoice);
});

app.put('/api/invoices/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.invoices.findIndex((i) => i.id === id);
  if (index === -1) return res.status(404).json({ error: 'Invoice not found.' });

  const current = db.invoices[index];
  const items = req.body.items !== undefined ? req.body.items : current.items;

  let subtotal = current.subtotal;
  let vatTotal = current.vatTotal;
  let discountTotal = current.discountTotal;
  let grandTotal = current.grandTotal;

  if (req.body.items !== undefined) {
    subtotal = items.reduce((acc: number, item: any) => acc + (Number(item.subtotal) || 0), 0);
    vatTotal = items.reduce((acc: number, item: any) => acc + (Number(item.vatAmount) || 0), 0);
    discountTotal = items.reduce((acc: number, item: any) => {
      const raw = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
      const disc = raw * ((Number(item.discountPercent) || 0) / 100);
      return acc + disc;
    }, 0);
    grandTotal = subtotal + vatTotal;
  }

  const amountPaid = req.body.amountPaid !== undefined ? Number(req.body.amountPaid) : current.amountPaid;
  const balanceDue = Math.max(0, grandTotal - amountPaid);

  let status = req.body.status !== undefined ? req.body.status : current.status;
  if (amountPaid >= grandTotal && grandTotal > 0) {
    status = 'Paid';
  } else if (amountPaid > 0 && amountPaid < grandTotal) {
    status = 'Partial';
  }

  db.invoices[index] = {
    ...current,
    ...req.body,
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    vatTotal: Math.round(vatTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    grandTotal: Math.round(grandTotal * 100) / 100,
    amountPaid: Math.round(amountPaid * 100) / 100,
    balanceDue: Math.round(balanceDue * 100) / 100,
    status,
  };

  saveDatabase(db);
  res.json(db.invoices[index]);
});

app.post('/api/invoices/:id/clone', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const original = db.invoices.find((i) => i.id === id);
  if (!original) return res.status(404).json({ error: 'Invoice not found.' });

  const newInvoiceNumber = generateSequentialCode('INV', db.invoices.length);
  const cloned: Invoice = {
    ...original,
    id: 'inv_' + Date.now(),
    invoiceNumber: newInvoiceNumber,
    issueDate: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    amountPaid: 0,
    balanceDue: original.grandTotal,
    status: 'Draft',
    linkedDeliveryNoteId: undefined,
    linkedQuotationId: undefined,
    createdAt: new Date().toISOString(),
    notes: `Cloned from ${original.invoiceNumber}. ${original.notes}`,
  };

  db.invoices.unshift(cloned);
  saveDatabase(db);
  res.status(201).json(cloned);
});

app.post('/api/invoices/:id/generate-delivery-note', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const invoice = db.invoices.find((i) => i.id === id);
  if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });

  const dnNumber = generateSequentialCode('DN', db.deliveryNotes.length);
  const newDn: DeliveryNote = {
    id: 'dn_' + Date.now(),
    deliveryNoteNumber: dnNumber,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerId: invoice.customerId,
    customerName: invoice.customerName,
    branchId: invoice.branchId,
    branchName: invoice.branchName || invoice.customerTradingName,
    deliveryAddress: invoice.deliveryAddress,
    recipientName: req.body.recipientName || '',
    recipientPhone: req.body.recipientPhone || '',
    driverName: req.body.driverName || 'Dispatch Driver',
    vehicleReg: req.body.vehicleReg || '',
    dispatchDate: new Date().toISOString(),
    specialInstructions: req.body.specialInstructions || 'Handle with care. Return delivery crates upon dropoff.',
    items: invoice.items.map((it) => ({
      id: 'dn_it_' + Math.random().toString(36).substring(2, 7),
      sku: it.sku,
      description: it.description,
      packSize: it.packSize,
      quantityOrdered: it.quantity,
      quantityDelivered: it.quantity,
    })),
    status: 'Draft',
    notes: `Generated from Tax Invoice ${invoice.invoiceNumber}`,
    createdAt: new Date().toISOString(),
  };

  invoice.linkedDeliveryNoteId = newDn.id;
  db.deliveryNotes.unshift(newDn);
  saveDatabase(db);
  res.status(201).json({ deliveryNote: newDn, invoice });
});

app.delete('/api/invoices/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.invoices = db.invoices.filter((i) => i.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Delivery Notes & POD Routes
// ----------------------------------------------------
app.get('/api/delivery-notes', requireAuth, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.deliveryNotes);
});

app.post('/api/delivery-notes', requireAuth, (req: Request, res: Response) => {
  const db = getDatabase();
  const dnNumber = req.body.deliveryNoteNumber || generateSequentialCode('DN', db.deliveryNotes.length);

  const newDn: DeliveryNote = {
    id: 'dn_' + Date.now(),
    deliveryNoteNumber: dnNumber,
    invoiceId: req.body.invoiceId || '',
    invoiceNumber: req.body.invoiceNumber || '',
    customerId: req.body.customerId,
    customerName: req.body.customerName,
    branchId: req.body.branchId,
    branchName: req.body.branchName,
    deliveryAddress: req.body.deliveryAddress,
    recipientName: req.body.recipientName,
    recipientPhone: req.body.recipientPhone,
    driverName: req.body.driverName || 'Dispatch Driver',
    vehicleReg: req.body.vehicleReg || '',
    dispatchDate: req.body.dispatchDate || new Date().toISOString(),
    deliveryDate: req.body.deliveryDate,
    specialInstructions: req.body.specialInstructions || '',
    items: req.body.items || [],
    status: req.body.status || 'Draft',
    podSignature: req.body.podSignature,
    podReceivedBy: req.body.podReceivedBy,
    podReceivedAt: req.body.podReceivedAt,
    notes: req.body.notes || '',
    createdAt: new Date().toISOString(),
  };

  db.deliveryNotes.unshift(newDn);
  saveDatabase(db);
  res.status(201).json(newDn);
});

app.put('/api/delivery-notes/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.deliveryNotes.findIndex((d) => d.id === id);
  if (index === -1) return res.status(404).json({ error: 'Delivery note not found.' });

  db.deliveryNotes[index] = { ...db.deliveryNotes[index], ...req.body };
  saveDatabase(db);
  res.json(db.deliveryNotes[index]);
});

app.post('/api/delivery-notes/:id/pod', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const { podSignature, podReceivedBy, podReceivedAt, notes } = req.body;
  const db = getDatabase();
  const dn = db.deliveryNotes.find((d) => d.id === id);
  if (!dn) return res.status(404).json({ error: 'Delivery note not found.' });

  dn.podSignature = podSignature;
  dn.podReceivedBy = podReceivedBy;
  dn.podReceivedAt = podReceivedAt || new Date().toISOString();
  dn.deliveryDate = podReceivedAt || new Date().toISOString();
  dn.status = 'Delivered';
  if (notes) dn.notes = `${dn.notes ? dn.notes + ' ' : ''}${notes}`;

  saveDatabase(db);
  res.json(dn);
});

app.delete('/api/delivery-notes/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.deliveryNotes = db.deliveryNotes.filter((d) => d.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Quotations Routes & 1-Click Conversion
// ----------------------------------------------------
app.get('/api/quotations', requireAuth, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.quotations);
});

app.post('/api/quotations', requireAuth, (req: Request, res: Response) => {
  const db = getDatabase();
  const quoteNumber = req.body.quoteNumber || generateSequentialCode('QTE', db.quotations.length);

  const items = req.body.items || [];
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
    quoteNumber,
    customerId: req.body.customerId,
    customerName: req.body.customerName,
    customerTradingName: req.body.customerTradingName || req.body.customerName,
    branchId: req.body.branchId,
    branchName: req.body.branchName,
    issueDate: req.body.issueDate || new Date().toISOString().split('T')[0],
    expiryDate: req.body.expiryDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    vatTotal: Math.round(vatTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    grandTotal: Math.round(grandTotal * 100) / 100,
    status: req.body.status || 'Draft',
    terms: req.body.terms || 'Strictly 30 days quote validity.',
    createdAt: new Date().toISOString(),
  };

  db.quotations.unshift(newQuote);
  saveDatabase(db);
  res.status(201).json(newQuote);
});

app.put('/api/quotations/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.quotations.findIndex((q) => q.id === id);
  if (index === -1) return res.status(404).json({ error: 'Quotation not found.' });

  const current = db.quotations[index];
  const items = req.body.items !== undefined ? req.body.items : current.items;

  let subtotal = current.subtotal;
  let vatTotal = current.vatTotal;
  let discountTotal = current.discountTotal;
  let grandTotal = current.grandTotal;

  if (req.body.items !== undefined) {
    subtotal = items.reduce((acc: number, item: any) => acc + (Number(item.subtotal) || 0), 0);
    vatTotal = items.reduce((acc: number, item: any) => acc + (Number(item.vatAmount) || 0), 0);
    discountTotal = items.reduce((acc: number, item: any) => {
      const raw = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
      const disc = raw * ((Number(item.discountPercent) || 0) / 100);
      return acc + disc;
    }, 0);
    grandTotal = subtotal + vatTotal;
  }

  db.quotations[index] = {
    ...current,
    ...req.body,
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    vatTotal: Math.round(vatTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    grandTotal: Math.round(grandTotal * 100) / 100,
  };

  saveDatabase(db);
  res.json(db.quotations[index]);
});

// 1-Click Conversion to Active Tax Invoice & Delivery Note
app.post('/api/quotations/:id/convert', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const quote = db.quotations.find((q) => q.id === id);
  if (!quote) return res.status(404).json({ error: 'Quotation not found.' });

  const customer = db.customers.find((c) => c.id === quote.customerId);
  const branch = customer?.branches.find((b) => b.id === quote.branchId);

  const invoiceNumber = generateSequentialCode('INV', db.invoices.length);
  const dnNumber = generateSequentialCode('DN', db.deliveryNotes.length);

  // 1. Create Tax Invoice
  const newInvoice: Invoice = {
    id: 'inv_' + Date.now(),
    invoiceNumber,
    customerId: quote.customerId,
    customerName: quote.customerName,
    customerTradingName: quote.customerTradingName,
    branchId: quote.branchId,
    branchName: quote.branchName || branch?.branchName,
    deliveryAddress: branch?.deliveryAddress || customer?.branches[0]?.deliveryAddress || 'Standard Delivery',
    customerVat: customer?.vatNumber || '',
    issueDate: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    items: quote.items,
    subtotal: quote.subtotal,
    vatTotal: quote.vatTotal,
    discountTotal: quote.discountTotal,
    grandTotal: quote.grandTotal,
    amountPaid: 0,
    balanceDue: quote.grandTotal,
    status: 'Sent',
    notes: `Converted from Quotation ${quote.quoteNumber}. ${quote.terms}`,
    linkedQuotationId: quote.id,
    createdAt: new Date().toISOString(),
    createdBy: 'Quotation Conversion',
  };

  // 2. Create Linked Delivery Note
  const newDn: DeliveryNote = {
    id: 'dn_' + (Date.now() + 1),
    deliveryNoteNumber: dnNumber,
    invoiceId: newInvoice.id,
    invoiceNumber: newInvoice.invoiceNumber,
    customerId: quote.customerId,
    customerName: quote.customerName,
    branchId: quote.branchId,
    branchName: quote.branchName || branch?.branchName || quote.customerTradingName,
    deliveryAddress: newInvoice.deliveryAddress,
    recipientName: branch?.contactPerson || customer?.primaryContact || '',
    recipientPhone: branch?.phone || customer?.primaryPhone || '',
    driverName: 'Dispatch Logistics',
    vehicleReg: '',
    dispatchDate: new Date().toISOString(),
    specialInstructions: 'Converted from accepted quotation. Check all counts upon dispatch.',
    items: quote.items.map((it) => ({
      id: 'dn_it_' + Math.random().toString(36).substring(2, 7),
      sku: it.sku,
      description: it.description,
      packSize: it.packSize,
      quantityOrdered: it.quantity,
      quantityDelivered: it.quantity,
    })),
    status: 'Draft',
    notes: `Linked to Tax Invoice ${newInvoice.invoiceNumber} (ex Quote ${quote.quoteNumber})`,
    createdAt: new Date().toISOString(),
  };

  newInvoice.linkedDeliveryNoteId = newDn.id;
  quote.status = 'Converted';
  quote.convertedInvoiceId = newInvoice.id;
  quote.convertedDeliveryNoteId = newDn.id;

  db.invoices.unshift(newInvoice);
  db.deliveryNotes.unshift(newDn);
  saveDatabase(db);

  res.status(201).json({
    success: true,
    quotation: quote,
    invoice: newInvoice,
    deliveryNote: newDn,
  });
});

app.delete('/api/quotations/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.quotations = db.quotations.filter((q) => q.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// Payments & Accounts Receivable Ledger
// ----------------------------------------------------
app.get('/api/payments', requireAuth, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.payments);
});

app.post('/api/payments', requireAuth, (req: Request, res: Response) => {
  const db = getDatabase();
  const paymentNumber = req.body.paymentNumber || generateSequentialCode('PAY', db.payments.length);

  const amount = Number(req.body.amount) || 0;
  const invoice = db.invoices.find((i) => i.id === req.body.invoiceId);

  const newPayment: Payment = {
    id: 'pay_' + Date.now(),
    paymentNumber,
    invoiceId: req.body.invoiceId || '',
    invoiceNumber: req.body.invoiceNumber || invoice?.invoiceNumber || '',
    customerId: req.body.customerId || invoice?.customerId || '',
    customerName: req.body.customerName || invoice?.customerName || '',
    paymentDate: req.body.paymentDate || new Date().toISOString().split('T')[0],
    amount: Math.round(amount * 100) / 100,
    paymentMethod: req.body.paymentMethod || 'Bank Transfer / EFT',
    referenceNumber: req.body.referenceNumber || '',
    notes: req.body.notes || '',
    recordedBy: req.body.recordedBy || 'Accounts Officer',
    createdAt: new Date().toISOString(),
  };

  // Reconcile and update invoice balance
  if (invoice) {
    invoice.amountPaid = Math.round((invoice.amountPaid + amount) * 100) / 100;
    invoice.balanceDue = Math.max(0, Math.round((invoice.grandTotal - invoice.amountPaid) * 100) / 100);

    if (invoice.balanceDue <= 0.01) {
      invoice.status = 'Paid';
    } else if (invoice.amountPaid > 0) {
      invoice.status = 'Partial';
    }
  }

  db.payments.unshift(newPayment);
  saveDatabase(db);
  res.status(201).json({ payment: newPayment, updatedInvoice: invoice });
});

app.delete('/api/payments/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const payment = db.payments.find((p) => p.id === id);
  if (!payment) return res.status(404).json({ error: 'Payment not found.' });

  // Reverse payment from invoice balance if linked
  if (payment.invoiceId) {
    const invoice = db.invoices.find((i) => i.id === payment.invoiceId);
    if (invoice) {
      invoice.amountPaid = Math.max(0, Math.round((invoice.amountPaid - payment.amount) * 100) / 100);
      invoice.balanceDue = Math.max(0, Math.round((invoice.grandTotal - invoice.amountPaid) * 100) / 100);
      if (invoice.amountPaid <= 0) {
        invoice.status = 'Sent';
      } else if (invoice.balanceDue > 0) {
        invoice.status = 'Partial';
      } else {
        invoice.status = 'Paid';
      }
    }
  }

  db.payments = db.payments.filter((p) => p.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

// ----------------------------------------------------
// CRM Sales Leads & Communications Hub
// ----------------------------------------------------
app.get('/api/leads', requireAuth, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.leads);
});

app.post('/api/leads', requireAuth, (req: Request, res: Response) => {
  const db = getDatabase();
  const newLead: Lead = {
    id: 'lead_' + Date.now(),
    title: req.body.title,
    companyName: req.body.companyName,
    contactPerson: req.body.contactPerson || '',
    email: req.body.email || '',
    phone: req.body.phone || '',
    stage: req.body.stage || 'New',
    estimatedValue: Number(req.body.estimatedValue) || 0,
    probability: Number(req.body.probability) || 20,
    notes: req.body.notes || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  db.leads.unshift(newLead);
  saveDatabase(db);
  res.status(201).json(newLead);
});

app.put('/api/leads/:id', requireAuth, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  const index = db.leads.findIndex((l) => l.id === id);
  if (index === -1) return res.status(404).json({ error: 'Lead not found.' });

  db.leads[index] = { ...db.leads[index], ...req.body, updatedAt: new Date().toISOString() };
  saveDatabase(db);
  res.json(db.leads[index]);
});

app.delete('/api/leads/:id', requireAdmin, (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDatabase();
  db.leads = db.leads.filter((l) => l.id !== id);
  saveDatabase(db);
  res.json({ success: true });
});

app.get('/api/communications', requireAuth, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json(db.communications);
});

app.post('/api/communications', requireAuth, (req: Request, res: Response) => {
  const db = getDatabase();
  const newComm: CommunicationLog = {
    id: 'comm_' + Date.now(),
    targetType: req.body.targetType || 'customer',
    targetId: req.body.targetId || '',
    targetName: req.body.targetName || '',
    type: req.body.type || 'Email',
    subject: req.body.subject,
    content: req.body.content,
    direction: req.body.direction || 'Outbound',
    date: req.body.date || new Date().toISOString(),
    author: req.body.author || 'System User',
  };

  db.communications.unshift(newComm);
  saveDatabase(db);
  res.status(201).json(newComm);
});

// ----------------------------------------------------
// Database Explorer, Backup & Portability Routes
// ----------------------------------------------------
app.get('/api/database/backup', requireAdmin, (_req: Request, res: Response) => {
  const db = stripSensitiveFromDb(getDatabase());
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename=ApexERP_Backup_${new Date().toISOString().split('T')[0]}.json`);
  res.send(JSON.stringify(db, null, 2));
});

app.post('/api/database/restore', requireAdmin, (req: Request, res: Response) => {
  try {
    const importedDb = req.body as ERPDatabase;
    if (!importedDb || !importedDb.company || !Array.isArray(importedDb.users)) {
      return res.status(400).json({ error: 'Invalid ERP backup file structure.' });
    }
    const current = getDatabase();
    // Preserve server-side hashed passwords when restoring sanitized backups
    const mergedUsers = importedDb.users.map((u) => {
      const existing = current.users.find((cu) => cu.id === u.id || cu.email.toLowerCase() === (u.email || '').toLowerCase());
      return {
        ...u,
        password: u.password && u.password.startsWith('scrypt$') ? u.password : existing?.password || '',
      };
    });
    saveDatabase({ ...importedDb, users: mergedUsers });
    res.json({ success: true, message: 'Database successfully restored.' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to restore database: ' + err.message });
  }
});

app.post('/api/database/purge', requireAdmin, (_req: Request, res: Response) => {
  const db = getDatabase();
  db.users = (db.users || []).filter((u) => u.role === 'super_admin' || u.email.toLowerCase() === 'admin@savoure.co.za');
  db.customers = [];
  db.products = [];
  db.categories = [];
  db.invoices = [];
  db.deliveryNotes = [];
  db.quotations = [];
  db.payments = [];
  db.creditNotes = [];
  db.enquiries = [];
  db.merchantOrders = [];
  db.merchantReports = [];
  db.posTransactions = [];
  db.posSessions = [];
  db.productionLines = [];
  db.productionBatches = [];
  db.staff = [];
  db.payrollPayouts = [];
  db.stockPurchases = [];
  db.stockItemStatuses = [];
  db.stockMovements = [];
  db.journalEntries = [];
  db.leads = [];
  db.communications = [];
  db.loginLogs = [];
  db.liveNews = [];
  saveDatabase(db);
  res.json({ success: true, message: 'All fake and transactional records purged successfully.' });
});

app.get('/api/database/collections', requireAdmin, (_req: Request, res: Response) => {
  const db = getDatabase();
  res.json({
    counts: {
      users: db.users.length,
      customers: db.customers.length,
      products: db.products.length,
      invoices: db.invoices.length,
      deliveryNotes: db.deliveryNotes.length,
      quotations: db.quotations.length,
      payments: db.payments.length,
      creditNotes: (db.creditNotes || []).length,
      enquiries: (db.enquiries || []).length,
      leads: db.leads.length,
      communications: db.communications.length,
    },
    raw: {
      users: db.users.map(({ password: _, ...u }) => u),
      company: stripSensitiveFromCompany(db.company),
      customers: db.customers,
      products: db.products,
      invoices: db.invoices,
      deliveryNotes: db.deliveryNotes,
      quotations: db.quotations,
      payments: db.payments,
      creditNotes: db.creditNotes || [],
      enquiries: db.enquiries || [],
      leads: db.leads,
      communications: db.communications,
    }
  });
});

// Full state sync for multi-device instant sync (Authenticated Only; secrets stripped)
app.get('/api/sync', requireAuth, (_req: Request, res: Response) => {
  const db = stripSensitiveFromDb(getDatabase());
  res.json(db);
});

app.post('/api/sync', requireAuth, (req: Request, res: Response) => {
  try {
    const payload = req.body;
    const authUser = (req as any).authUser as User;
    if (payload && typeof payload === 'object') {
      const current = getDatabase();
      const safePayload = { ...payload };
      // Only super_admin may update user accounts, and never wipe server password hashes
      if (authUser.role !== 'super_admin') {
        delete safePayload.users;
      } else if (Array.isArray(safePayload.users)) {
        safePayload.users = safePayload.users.map((u: User) => {
          const existing = current.users.find((cu) => cu.id === u.id || cu.email.toLowerCase() === (u.email || '').toLowerCase());
          const nextPass =
            u.password && u.password.startsWith('scrypt$')
              ? u.password
              : u.password && u.password.trim()
                ? hashPassword(u.password.trim())
                : existing?.password || '';
          return { ...u, password: nextPass };
        });
      }
      const updated = {
        ...current,
        ...safePayload,
        lastUpdated: new Date().toISOString()
      };
      saveDatabase(updated);
      res.json({ success: true, lastUpdated: updated.lastUpdated });
    } else {
      res.status(400).json({ error: 'Invalid payload' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Sync write failed' });
  }
});

// In-memory store for registered FCM device tokens & push notification logs
const registeredDeviceTokens = new Map<string, { token: string; userId?: string; isMobile?: boolean; timestamp: string }>();
const orderNotificationsHistory: Array<{ id: string; orderId: string; orderNumber: string; merchantName: string; total: number; title: string; body: string; timestamp: string }> = [];

// FCM Token Registration Endpoint
app.post('/api/fcm/register-token', requireAuth, (req: Request, res: Response) => {
  try {
    const { token, userId, isMobile } = req.body;
    if (!token) {
      return res.status(400).json({ error: 'FCM Token is required.' });
    }
    registeredDeviceTokens.set(token, {
      token,
      userId: userId || (req as any).authUser?.id || 'authenticated',
      isMobile: Boolean(isMobile),
      timestamp: new Date().toISOString(),
    });
    console.log(`[FCM Server] Device registered for push notifications. Total devices: ${registeredDeviceTokens.size}`);
    return res.json({ success: true, registeredCount: registeredDeviceTokens.size });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// FCM Order Notification Broadcast Endpoint
app.post('/api/fcm/send-order-notification', requireAuth, (req: Request, res: Response) => {
  try {
    const { orderId, orderNumber, merchantName, total, title, body } = req.body;
    const notificationItem = {
      id: 'notif_' + Date.now(),
      orderId: orderId || '',
      orderNumber: orderNumber || 'ORD',
      merchantName: merchantName || 'Merchant',
      total: Number(total) || 0,
      title: title || `🔔 New Order: ${orderNumber}`,
      body: body || `${merchantName} placed an order.`,
      timestamp: new Date().toISOString(),
    };
    orderNotificationsHistory.unshift(notificationItem);
    if (orderNotificationsHistory.length > 50) orderNotificationsHistory.pop();

    console.log(`[FCM Server] Order Notification Broadcasted: ${notificationItem.orderNumber} from ${notificationItem.merchantName} (Total devices: ${registeredDeviceTokens.size})`);
    return res.json({ success: true, deliveredToCount: registeredDeviceTokens.size, notification: notificationItem });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Retrieve Order Push Notifications
app.get('/api/fcm/notifications', requireAuth, (_req: Request, res: Response) => {
  res.json({ notifications: orderNotificationsHistory });
});

// ----------------------------------------------------
// Live News24 (South Africa) RSS Feed Proxy & Cache
// ----------------------------------------------------
export interface News24Article {
  id: string;
  title: string;
  summary: string;
  url: string;
  section: string;
  publishedAt: string;
  source: string;
}

let news24Cache: {
  fetchedAt: number;
  articles: News24Article[];
} | null = null;

const NEWS24_CACHE_TTL_MS = 3 * 60 * 1000;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec) || 32))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeHtmlEntities(m[1]) : '';
}

function resolveNews24UrlAndSection(rawUrl: string): { url: string; section: string } {
  let cleanUrl = rawUrl.trim();
  try {
    const parsed = new URL(cleanUrl);
    if (parsed.hostname.includes('bing.com') && parsed.searchParams.get('url')) {
      cleanUrl = parsed.searchParams.get('url') || cleanUrl;
    }
  } catch {}

  let safeUrl = 'https://www.news24.com/';
  let section = 'News24';
  try {
    const u = new URL(cleanUrl);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      safeUrl = u.toString();
      if (u.hostname.includes('news24.com')) {
        const seg = u.pathname.split('/').filter(Boolean)[0]?.toLowerCase() || '';
        if (seg === 'fin24') section = 'Fin24';
        else if (seg === 'sport') section = 'Sport24';
        else if (seg === 'politics') section = 'Politics';
        else if (seg === 'southafrica' || seg === 'news') section = 'South Africa';
        else if (seg === 'business') section = 'Business';
        else if (seg === 'life' || seg === 'citypress') section = 'Lifestyle';
      }
    }
  } catch {}

  return { url: safeUrl, section };
}

function cleanNews24Summary(rawDesc: string, title: string): string {
  const cleaned = decodeHtmlEntities(rawDesc);
  if (
    !cleaned ||
    cleaned.toLowerCase().includes('shape the future with knowledge') ||
    cleaned.toLowerCase().includes('free 14-day subscription') ||
    cleaned.toLowerCase() === title.toLowerCase()
  ) {
    return '';
  }
  return cleaned.length > 220 ? `${cleaned.slice(0, 217)}...` : cleaned;
}

async function fetchLiveNews24Articles(): Promise<News24Article[]> {
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: 'application/rss+xml, application/xml, text/xml, */*',
  };

  const sources = [
    {
      kind: 'bing' as const,
      url: 'https://www.bing.com/news/search?q=site%3Anews24.com&format=rss',
      defaultSection: 'News24',
    },
    {
      kind: 'google' as const,
      url: 'https://news.google.com/rss?hl=en-ZA&gl=ZA&ceid=ZA:en',
      defaultSection: 'South Africa',
    },
    {
      kind: 'google' as const,
      url: 'https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-ZA&gl=ZA&ceid=ZA:en',
      defaultSection: 'Fin24 · Business',
    },
  ];

  const results = await Promise.allSettled(
    sources.map(async (src) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(src.url, { headers, signal: controller.signal });
        if (!res.ok) return [] as News24Article[];
        const xml = await res.text();
        const items = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
        const parsed: News24Article[] = [];

        for (const item of items) {
          const rawTitle = extractXmlTag(item, 'title');
          const rawLink = extractXmlTag(item, 'link');
          const rawDesc = extractXmlTag(item, 'description');
          const rawPubDate = extractXmlTag(item, 'pubDate');
          const rawSource = extractXmlTag(item, 'source');

          if (src.kind === 'google') {
            const isNews24 = /news24|fin24/i.test(rawSource) || /\s[-–—]\s*(News24|Fin24)$/i.test(rawTitle);
            if (!isNews24) continue;
          }

          const title = rawTitle.replace(/\s*[-–—]\s*(News24|Fin24)\s*$/i, '').trim();
          if (!title) continue;

          const { url, section: resolvedSection } = resolveNews24UrlAndSection(rawLink);
          const section =
            resolvedSection !== 'News24'
              ? resolvedSection
              : /fin24/i.test(rawSource)
              ? 'Fin24'
              : src.defaultSection;

          const ts = Date.parse(rawPubDate);
          const publishedAt = !Number.isNaN(ts) ? new Date(ts).toISOString() : new Date().toISOString();

          parsed.push({
            id: `n24_${Buffer.from(title.toLowerCase().slice(0, 48)).toString('base64url')}`,
            title,
            summary: cleanNews24Summary(rawDesc, title),
            url: url || 'https://www.news24.com/',
            section,
            publishedAt,
            source: 'News24',
          });
        }
        return parsed;
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const seenTitles = new Set<string>();
  const merged: News24Article[] = [];

  for (const res of results) {
    if (res.status !== 'fulfilled') continue;
    for (const art of res.value) {
      const key = art.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
      if (!key || seenTitles.has(key)) continue;
      seenTitles.add(key);
      merged.push(art);
    }
  }

  merged.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  return merged.slice(0, 25);
}

app.get('/api/news/news24', async (req: Request, res: Response) => {
  const forceRefresh = req.query.refresh === '1';
  const now = Date.now();

  if (!forceRefresh && news24Cache && now - news24Cache.fetchedAt < NEWS24_CACHE_TTL_MS) {
    return res.json({
      source: 'News24',
      fetchedAt: new Date(news24Cache.fetchedAt).toISOString(),
      cached: true,
      articles: news24Cache.articles,
    });
  }

  try {
    const articles = await fetchLiveNews24Articles();
    if (articles.length > 0) {
      news24Cache = { fetchedAt: now, articles };
      return res.json({
        source: 'News24',
        fetchedAt: new Date(now).toISOString(),
        cached: false,
        articles,
      });
    }

    if (news24Cache) {
      return res.json({
        source: 'News24',
        fetchedAt: new Date(news24Cache.fetchedAt).toISOString(),
        cached: true,
        articles: news24Cache.articles,
      });
    }

    return res.json({
      source: 'News24',
      fetchedAt: new Date(now).toISOString(),
      cached: false,
      articles: [],
    });
  } catch (err: any) {
    if (news24Cache) {
      return res.json({
        source: 'News24',
        fetchedAt: new Date(news24Cache.fetchedAt).toISOString(),
        cached: true,
        articles: news24Cache.articles,
      });
    }
    return res.status(502).json({
      source: 'News24',
      error: err?.message || 'Unable to reach live News24 feed.',
      articles: [],
    });
  }
});

// Fallback for unmatched API routes - always returns JSON, never HTML
app.all('/api/*', (req: Request, res: Response) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
});

// Global Express error handler to guarantee JSON response and prevent HTML 500 error pages
app.use((err: any, _req: Request, res: Response, _next: any) => {
  console.error('Server error:', err);
  res.status(500).json({ error: err?.message || 'Internal server error occurred.' });
});

export default app;
