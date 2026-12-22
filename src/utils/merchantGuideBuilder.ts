import { CompanySettings, MerchantPortalSettings } from '../types/erp';
import { SHOWCASE_CONTACT } from '../components/showcase/showcaseData';
import { normalizeMerchantSettings } from './merchantRules';

export type GuideEdition = 'complete' | 'ceo' | 'staff';
export type GuideAudience = 'both' | 'ceo' | 'staff';

export interface GuideStep {
  stepNumber: number;
  title: string;
  audience: GuideAudience;
  whereToGo: string;
  whatToPress: string;
  instructions: string[];
  whatHappens: string;
  proTip?: string;
}

export interface GuideChapter {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  category: string;
  audience: GuideAudience;
  overview: string;
  steps: GuideStep[];
  quickChecklist?: string[];
}

export interface GuideAccessRow {
  feature: string;
  category: string;
  whatItDoes: string;
  ceoAccess: string;
  staffAccess: string;
}

export interface GuideFaqItem {
  question: string;
  answer: string;
  audience: GuideAudience;
}

export interface MerchantGuideOptions {
  edition: GuideEdition;
  portalUrl: string;
  company?: CompanySettings | null;
  merchantSettings?: MerchantPortalSettings | null;
  storeName?: string;
  contactName?: string;
  branch?: string;
  ceoUsername?: string;
  staffUsername?: string;
  includeCredentialBox?: boolean;
  customWelcomeNote?: string;
}

export interface BuiltMerchantGuide {
  edition: GuideEdition;
  editionTitle: string;
  editionSubtitle: string;
  generatedDateLabel: string;
  portalUrl: string;
  companyName: string;
  supportPhone: string;
  supportWhatsApp: string;
  supportEmail: string;
  orderingWindowSummary: string;
  cutoffSummary: string;
  moqSummary: string;
  chapters: GuideChapter[];
  accessMatrix: GuideAccessRow[];
  faqs: GuideFaqItem[];
  totalSteps: number;
}

export function escapeHtml(value: string | number | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSouthAfricanDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-ZA', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      timeZone: 'Africa/Johannesburg',
    }).format(date);
  } catch {
    return date.toISOString().split('T')[0];
  }
}

export function getEditionMeta(edition: GuideEdition): {
  title: string;
  shortLabel: string;
  subtitle: string;
  fileSlug: string;
} {
  switch (edition) {
    case 'ceo':
      return {
        title: 'Accounts Team Executive Portal Handbook',
        shortLabel: 'Accounts Team Edition',
        subtitle:
          'Complete step-by-step guide covering ordering, live dispatch tracking, digital POD signing, SARS tax invoices, submitting payments & proof of payment, credit notes, financial statements, and phone push alerts.',
        fileSlug: 'Accounts-Team-Guide',
      };
    case 'staff':
      return {
        title: 'Staff Ordering & Dispatch Quick Manual',
        shortLabel: 'Staff Ordering Edition',
        subtitle:
          'Focused step-by-step operating manual for store & kitchen staff covering sign-in, placing fresh/frozen wholesale orders, repeat orders, live tracking, and order push alerts.',
        fileSlug: 'Staff-Ordering-Guide',
      };
    case 'complete':
    default:
      return {
        title: 'Complete Merchant Portal User Manual (Accounts Team + Staff)',
        shortLabel: 'Complete Manual (Accounts Team + Staff)',
        subtitle:
          'Master step-by-step instruction manual for every screen, tab, button, and workflow in the Savouré Merchant Portal — suitable for store owners, accounts teams, and ordering staff.',
        fileSlug: 'Complete-Merchant-Manual',
      };
  }
}

export const MERCHANT_ACCESS_MATRIX: GuideAccessRow[] = [
  {
    feature: 'Merchant Login Screen',
    category: 'Access',
    whatItDoes: 'Single sign-in screen that automatically detects Accounts Team or Staff level from your credentials.',
    ceoAccess: 'Full Accounts Team Portal',
    staffAccess: 'Staff Ordering Desk Only',
  },
  {
    feature: 'Wholesale Order Desk (Fresh & Frozen)',
    category: 'Ordering',
    whatItDoes: 'Browse live bakery catalogue, select pack sizes, Fresh or Frozen (-18°C), and submit orders.',
    ceoAccess: 'Full Access',
    staffAccess: 'Full Access',
  },
  {
    feature: 'Express Bulk Matrix & 1-Tap Repeat Order',
    category: 'Ordering',
    whatItDoes: 'High-speed bulk tabular ordering and 1-tap repeating of standing/previous orders.',
    ceoAccess: 'Full Access',
    staffAccess: 'Full Access',
  },
  {
    feature: 'My Orders & Active Bakery Queue',
    category: 'Dispatch',
    whatItDoes: 'Track live order status from Pending -> Accepted -> Preparing -> Dispatched -> Delivered.',
    ceoAccess: 'Full Access',
    staffAccess: 'Full Access',
  },
  {
    feature: 'Delivery Notes & Digital POD Signing',
    category: 'Dispatch',
    whatItDoes: 'Inspect driver/vehicle manifests and sign touch-screen Proof of Delivery on arrival.',
    ceoAccess: 'Full Access',
    staffAccess: 'Hidden (Accounts Team Only)',
  },
  {
    feature: 'Tax Invoices & Outstanding Balances',
    category: 'Finance',
    whatItDoes: 'View live account balance, invoice payment status, and print SARS-compliant Tax Invoices.',
    ceoAccess: 'Full Access',
    staffAccess: 'Hidden (Accounts Team Only)',
  },
  {
    feature: 'Payments & Proof of Payment (POP)',
    category: 'Finance',
    whatItDoes: 'Submit full or partial invoice payments with uploaded Proof of Payment for Admin verification.',
    ceoAccess: 'Full Access',
    staffAccess: 'Hidden (Accounts Team Only)',
  },
  {
    feature: 'Credit Notes & Refunds',
    category: 'Finance',
    whatItDoes: 'View applied credits, refunds, and print Credit Note, Original Invoice & Updated Invoice.',
    ceoAccess: 'Full Access',
    staffAccess: 'Hidden (Accounts Team Only)',
  },
  {
    feature: 'Executive Reports & Monthly Statements',
    category: 'Finance',
    whatItDoes: 'Generate Weekly/Monthly/Quarterly/Annual statements, archive history, print PDF or export CSV.',
    ceoAccess: 'Full Access',
    staffAccess: 'Hidden (Accounts Team Only)',
  },
  {
    feature: 'Phone Push Notifications',
    category: 'Alerts',
    whatItDoes: 'Receive lock-screen push alerts on iPhone, Android, or Desktop even when the app is closed.',
    ceoAccess: 'Orders + Invoices + Credits + Payments',
    staffAccess: 'Order Updates & Bakery Messages Only',
  },
];

export function buildMerchantGuideData(options: MerchantGuideOptions): BuiltMerchantGuide {
  const meta = getEditionMeta(options.edition);
  const companyName =
    options.company?.tradingName ||
    options.company?.companyName ||
    'Savouré Artisanal Bakery & Food Services';
  const supportPhone = options.company?.phone || SHOWCASE_CONTACT.whatsappDisplay || '061 364 5712';
  const supportWhatsApp = SHOWCASE_CONTACT.whatsappDisplay || supportPhone;
  const supportEmail = options.company?.email || SHOWCASE_CONTACT.email || 'orders@savoure.co.za';
  const portalUrl = (options.portalUrl || 'https://savoure.co.za').trim().replace(/\/+$/, '');

  const norm = normalizeMerchantSettings(options.merchantSettings);
  const firstOpenDay = Object.values(norm.schedule || {}).find((d) => d?.enabled);
  const windowHoursText = firstOpenDay
    ? `${firstOpenDay.openTime} – ${firstOpenDay.closeTime}`
    : '06:00 – 18:00';

  const orderingWindowSummary = norm.manualLockdown
    ? 'Ordering is temporarily paused by Bakery Dispatch. Portal sign-in remains open 24/7 for tracking and documents.'
    : norm.enforceLoginHours
      ? `Portal sign-in is open 24/7. Daily order submission window: ${windowHoursText} (South African Time, SAST).`
      : 'Portal sign-in and wholesale order submission are open 24/7 (South African Time, SAST).';

  const cutoffSummary = norm.enforceNextDayCutoff
    ? `Orders placed before ${norm.nextDayCutoffTime} SAST qualify for next-day delivery. Orders placed after ${norm.nextDayCutoffTime} SAST automatically schedule for the following delivery day.`
    : 'Standard next-day and future-dated delivery scheduling is available on the Order Desk.';

  const moqParts: string[] = [];
  if (norm.enforceMoq) {
    if (norm.globalMinOrderQty > 0) moqParts.push(`minimum ${norm.globalMinOrderQty} total packs per order`);
    if (norm.globalMinLineQty > 0) moqParts.push(`minimum ${norm.globalMinLineQty} packs per product line`);
    if (norm.globalMinOrderValue > 0) moqParts.push(`minimum order spend of R ${norm.globalMinOrderValue.toFixed(2)}`);
  }
  const moqSummary =
    moqParts.length > 0
      ? `Active wholesale MOQ rules: ${moqParts.join(', ')} (plus any product-specific pack minimums shown on product cards).`
      : 'Standard wholesale ordering applies — any product-specific pack minimums are displayed directly on the product card.';

  const allChapters: GuideChapter[] = [
    {
      id: 'chapter-1-login',
      number: '01',
      title: 'Getting Started & Signing In',
      subtitle: 'Opening the Savouré website and accessing your Merchant Portal securely',
      category: 'Onboarding & Access',
      audience: 'both',
      overview:
        'You can sign in to your Savouré Merchant Portal 24 hours a day from your smartphone, tablet, or office computer. Both Accounts Team accounts and Staff Ordering accounts use the exact same Merchant Login screen — your username and password automatically open the correct workspace.',
      steps: [
        {
          stepNumber: 1,
          title: 'Open the Savouré Portal Website',
          audience: 'both',
          whereToGo: `Open Safari (on iPhone), Chrome (on Android), or any browser on your computer and go to: ${portalUrl}`,
          whatToPress: 'Tap or click "Merchant Login" in the top navigation bar (on mobile phones, tap the Menu icon ☰ first, then tap "Merchant Login").',
          instructions: [
            `Type or tap the official portal web address: ${portalUrl}.`,
            'Wait for the Savouré Artisanal Pastry homepage to load.',
            'Look at the top-right corner of the navigation bar for the "Merchant Login" button.',
            'On a mobile phone, tap the menu icon in the top-right corner and select "Merchant Login".',
          ],
          whatHappens:
            'The Commercial Merchant Sign-In screen opens, displaying the Savouré logo on the left and the Merchant Login form on the right.',
          proTip:
            'Bookmark the page or install it to your phone Home Screen (see Chapter 02) so you can open the portal in 1 tap like a native app.',
        },
        {
          stepNumber: 2,
          title: 'Enter Your Assigned Username (or Email) & Password',
          audience: 'both',
          whereToGo: 'Merchant Login form on the right-hand side of the sign-in screen.',
          whatToPress: 'Tap the "Username or Email" field, then the "Password" field, and press "Access Merchant Portal".',
          instructions: [
            'In the "Username or Email" box, carefully type the exact username or email address issued to you by Savouré Dispatch (no extra spaces at the end).',
            'In the "Password" box, type your password (passwords are case-sensitive).',
            'If you want to double-check your spelling before signing in, press the Eye ("Show Password") icon on the right side of the password box.',
            'Leave "Keep me signed in on this device" ticked on your own personal phone or store computer so you do not have to re-type your password every morning.',
            'Press the dark brown "Access Merchant Portal" button to sign in.',
          ],
          whatHappens:
            'The system instantly verifies your credentials and detects your access level automatically. Accounts Team credentials open the full Executive Portal (Ordering, Tracking, POD, Invoices, Payments & POP, Credit Notes & Reports). Staff credentials open the focused Staff Ordering Desk (Ordering & Live Order Tracking only).',
          proTip:
            'If you see an "Invalid merchant credentials" message, tap the Eye icon to check for accidental capital letters or spaces, or message Savouré Dispatch on WhatsApp to reset your password.',
        },
        {
          stepNumber: 3,
          title: 'Signing Out Safely (Shared Store Tablets or Computers)',
          audience: 'both',
          whereToGo: 'Top-right Account Profile button (shows your initials / store name) on any portal screen.',
          whatToPress: 'Press your Account Profile button -> Press "Sign Out" at the bottom of the dropdown menu.',
          instructions: [
            'Click or tap your profile chip in the top-right corner of the portal navigation bar.',
            'Scroll to the bottom of the profile menu.',
            'Press "Sign Out" (shown in red).',
          ],
          whatHappens:
            'Your active session closes immediately and returns you to the public Savouré website. Always sign out if you use a shared back-office computer.',
        },
      ],
      quickChecklist: [
        'One single login screen works for both Accounts Team and Staff accounts automatically.',
        'Check spelling with the Eye icon if your password is rejected.',
        'Keep "Keep me signed in on this device" checked on personal phones for faster daily ordering.',
      ],
    },
    {
      id: 'chapter-2-install-app',
      number: '02',
      title: 'Installing the Portal as a Phone App (iPhone & Android)',
      subtitle: 'Add Savouré to your Home Screen for full-screen speed and lock-screen push alerts',
      category: 'Mobile Setup',
      audience: 'both',
      overview:
        'The Savouré Merchant Portal works as a full-screen Progressive Web App (PWA). Installing it to your Home Screen takes 15 seconds, removes browser address bars so you see more of the screen, and is REQUIRED on iPhone to receive instant lock-screen push notifications when orders are accepted or dispatched.',
      steps: [
        {
          stepNumber: 1,
          title: 'Install on iPhone / iPad (Must Use Safari)',
          audience: 'both',
          whereToGo: `Open Safari (Apple's built-in compass browser — not Chrome) and visit ${portalUrl}.`,
          whatToPress: 'Tap the Share icon (square with upward arrow ⬆️) at the bottom -> Scroll down and tap "Add to Home Screen" -> Tap "Add".',
          instructions: [
            'Open Safari on your iPhone (iOS 16.4 or newer is required for iPhone push alerts).',
            `Go to ${portalUrl} and sign in to your Merchant Portal.`,
            'Tap the Share button at the bottom centre of Safari (the square box with an arrow pointing upward).',
            'Scroll down the Share sheet and tap "Add to Home Screen".',
            'Confirm the app name ("Savouré") and tap "Add" in the top-right corner.',
            'Go to your iPhone Home Screen and open Savouré from the new Home Screen app icon from now on.',
          ],
          whatHappens:
            'Savouré installs as a full-screen icon directly on your iPhone Home Screen. Opening it from this icon unlocks full-screen navigation and enables iPhone lock-screen push notifications.',
          proTip:
            'Always open the portal using the new Home Screen icon — not inside Safari tabs — so your iPhone keeps you logged in and delivers push alerts reliably.',
        },
        {
          stepNumber: 2,
          title: 'Install on Android Phones (Google Chrome)',
          audience: 'both',
          whereToGo: `Open Google Chrome on your Android phone and visit ${portalUrl}.`,
          whatToPress: 'Tap the 3-dot Menu (⋮) in the top-right corner -> Tap "Install app" or "Add to Home screen" -> Tap "Install".',
          instructions: [
            `Open Google Chrome on your Android smartphone and navigate to ${portalUrl}.`,
            'Sign in to your Merchant Portal.',
            'Tap the three vertical dots (⋮) in the top-right corner of Chrome.',
            'Tap "Install app" (or "Add to Home screen" on older Android devices).',
            'Tap "Install" on the confirmation prompt.',
          ],
          whatHappens:
            'The Savouré app icon is added to your Android Home Screen and App Drawer, giving you 1-tap full-screen access and instant background notifications.',
        },
        {
          stepNumber: 3,
          title: 'Install on Office Desktop / Laptop (Windows or Mac)',
          audience: 'both',
          whereToGo: `Open Google Chrome or Microsoft Edge on your computer and go to ${portalUrl}.`,
          whatToPress: 'Click the Install Icon (computer screen with downward arrow) inside the right end of the browser address bar -> Click "Install".',
          instructions: [
            `Open ${portalUrl} in Google Chrome or Microsoft Edge.`,
            'Look at the right-hand side of the address bar for the small "Install Savouré" icon.',
            'Click it and choose "Install" to create a dedicated desktop window and taskbar/dock shortcut.',
          ],
          whatHappens:
            'Savouré opens in its own clean desktop app window without extra browser tabs.',
        },
      ],
    },
    {
      id: 'chapter-3-roles',
      number: '03',
      title: 'Accounts Team Login vs. Staff Ordering Login',
      subtitle: 'Understanding how dual-tier merchant access protects financial privacy',
      category: 'Access Control',
      audience: 'both',
      overview:
        'Every commercial merchant account can have two separate logins managed by Savouré Dispatch: an Accounts Team Login with complete financial and operational control, and a Staff Ordering Login designed purely for kitchen managers, bakers, or buyers to submit orders and track deliveries without ever seeing invoices, balances, payments, or statements.',
      steps: [
        {
          stepNumber: 1,
          title: 'How the Portal Knows Which Account Signed In',
          audience: 'both',
          whereToGo: 'Merchant Login screen -> Automatic routing upon pressing "Access Merchant Portal".',
          whatToPress: 'No toggle or switch needed — simply type your Accounts Team username/password OR your Staff username/password and press "Access Merchant Portal".',
          instructions: [
            'Share the Accounts Team username & password ONLY with the business owner, director, or finance/accounts team.',
            'Share the Staff Ordering username & password with store supervisors, kitchen chefs, or buyers who place daily bakery orders.',
            'When Staff sign in, all Tax Invoices, Payments & POP submissions, Outstanding Balances, Credit Notes, Digital PODs, and Executive Statements are automatically hidden — both in the menu and in push notification settings.',
            'Every order placed by Staff still links directly to your store account so the Accounts Team can see every order, delivery note, and invoice in real time.',
          ],
          whatHappens:
            'Your store team can order effortlessly every day while your pricing statements, account balances, payments, and SARS tax invoices remain strictly private to your Accounts Team.',
          proTip:
            'Need an additional Staff login or want to rotate a password when a staff member leaves? Message Savouré Dispatch on WhatsApp and we will update it within minutes.',
        },
      ],
    },
    {
      id: 'chapter-4-navigation',
      number: '04',
      title: 'Navigating the Executive Home Hub & Top Bar',
      subtitle: 'Master the layout, live KPI strip, subcategory directory, and quick actions',
      category: 'Portal Navigation',
      audience: 'both',
      overview:
        'As soon as you sign in, you land on your personalized Executive Home Hub ("Welcome back, [Your Store Name]"). From here, every tool in the portal is organized into clear subcategory tiles, a live account summary strip, and a clean top navigation bar.',
      steps: [
        {
          stepNumber: 1,
          title: 'Using the Top Navigation Bar',
          audience: 'both',
          whereToGo: 'Pinned sticky header at the very top of every screen.',
          whatToPress: 'Click the Savouré logo to return Home, or click any top link: "Home", "Order Desk", "My Orders", "Invoices" (Accounts Team), "Payments" (Accounts Team), "Reports" (Accounts Team), "Push Alerts", or your Profile Menu.',
          instructions: [
            'Top-Left — Savouré Brand Logo: Press anytime to return directly to the Executive Home Hub.',
            'Centre Navigation Links (Desktop): Jump directly between "Home", "Order Desk", "My Orders", plus "Invoices", "Payments", and "Reports" (visible on Accounts Team logins).',
            'Top-Right — "Push Alerts" Bell Button: Opens your Phone Push Notification setup panel.',
            'Top-Right — Account Profile Button: Opens the dropdown menu containing "Portal Home & Subcategories", "Refresh Account Data", "Phone Push Alerts", "Public Storefront", and "Sign Out".',
          ],
          whatHappens:
            'You can switch between any workspace in a single click without losing your place. Inside any module, a quick "Portal Home" back button and horizontal shortcut bar also appear right below the header.',
        },
        {
          stepNumber: 2,
          title: 'Reading the Welcome Hero & 4-Card Account Summary Strip',
          audience: 'both',
          whereToGo: 'Top section of the Executive Home Hub immediately after logging in.',
          whatToPress: 'Press "Place New Order" to start ordering immediately, or press "Repeat #[OrderNo]" to re-order your latest bakery order in one tap.',
          instructions: [
            'Check the Ordering Status Line right under your welcome greeting: it displays whether the daily ordering window is open and reminds you of the live next-day cutoff time.',
            'Check the 4 Summary Cards just below the banner:',
            '• Active Orders — Number of orders currently being prepared or out for delivery.',
            '• Total Orders — Lifetime wholesale orders placed by your store.',
            '• Accounts Team Login Cards 3 & 4 — Shows "Total Invoiced & Settled" and live "Account Balance" (clicks straight into Invoices).',
            '• Staff Login Cards 3 & 4 — Shows "Dispatched & Delivered" count and "Wholesale Catalogue" SKU count.',
          ],
          whatHappens:
            'You get an immediate operational snapshot of your store account the moment you open the portal.',
        },
        {
          stepNumber: 3,
          title: 'Finding Any Feature with the Subcategory Directory & Search',
          audience: 'both',
          whereToGo: 'Main Subcategory Tiles grid on the lower half of the Executive Home Hub.',
          whatToPress: 'Type a keyword into the Search box (e.g. "frozen", "invoice", "payment", "POD", "push") OR tap a Department Tab ("All Services", "Ordering", "Orders & Dispatch", "Billing & Finance", "Account & Alerts"), then tap any tile.',
          instructions: [
            'Use the Search bar to instantly filter tiles by name or function.',
            'Or press one of the Department Tabs to view grouped tiles:',
            '• Ordering — Wholesale Order Desk (Fresh), Frozen Retail Supply (-18°C), Express Bulk Matrix, Repeat Standing Order.',
            '• Orders & Dispatch — My Orders History, Active Bakery Queue, and (Accounts Team) Delivery Notes & POD.',
            '• Billing & Finance (Accounts Team Only) — Tax Invoices, Outstanding Balances, Submit Payment & POP, Credit Notes & Refunds, Reports & Statements.',
            '• Account & Alerts — Phone Push Alerts, Wholesale Support Desk (WhatsApp).',
            'Tap any tile to launch that exact view with the right filter already applied.',
          ],
          whatHappens:
            'Each tile acts as a direct shortcut straight into the exact workflow you need — saving clicks during busy store hours.',
          proTip:
            'Whenever you want fresh live updates from our bakery (for example right after dispatch approves your order or issues a new invoice), open your Profile Menu and press "Refresh Account Data".',
        },
      ],
    },
    {
      id: 'chapter-5-ordering',
      number: '05',
      title: 'Placing a Wholesale Order (Every Step & Option)',
      subtitle: 'Complete guide to selecting Fresh/Frozen stock, pack sizes, delivery dates, and submitting',
      category: 'Wholesale Ordering',
      audience: 'both',
      overview: `This is your primary daily workflow. Every order you submit goes live into the Savouré Bakery Production & Dispatch ERP in real time. Current policy: ${orderingWindowSummary} ${cutoffSummary} ${moqSummary}`,
      steps: [
        {
          stepNumber: 1,
          title: 'Open the Order Desk',
          audience: 'both',
          whereToGo: 'Executive Home Hub OR Top Navigation Bar.',
          whatToPress: 'Press "Place New Order" on the welcome banner, OR click "Order Desk" in the top bar, OR tap the "Wholesale Order Desk" tile (use "Frozen Retail Supply" tile to start directly in Frozen -18°C mode).',
          instructions: [
            'Open the Order Desk using any of the buttons above.',
            'Confirm your store name and wholesale pricing tier at the top — any custom Contract Rates agreed for your store are applied automatically.',
          ],
          whatHappens:
            'The live Wholesale Order Desk opens showing your full artisanal catalogue, layout switcher, Fresh/Frozen supply selector, and your live Order Cart.',
        },
        {
          stepNumber: 2,
          title: 'Choose Supply Format (Fresh Chilled vs. Frozen Retail) & View Layout',
          audience: 'both',
          whereToGo: 'Top toolbar of the Order Desk.',
          whatToPress: 'Choose "Fresh Chilled" or "Frozen (-18°C)" default supply mode, and pick either "Product Cards" or "Express Matrix" layout.',
          instructions: [
            'Default Supply Format: Select "Fresh Chilled" for daily ready-to-bake/serve pastry stock, or "Frozen (-18°C)" for barcoded retail freezer packs.',
            'You can also override Fresh vs. Frozen on any individual item inside your cart if you are placing a mixed order.',
            'Layout Mode: Choose "Product Cards" for visual browsing with product photos, OR choose "Express Matrix" for a compact spreadsheet-style list designed for fast bulk ordering.',
          ],
          whatHappens:
            'The catalogue updates immediately to match your preferred ordering style and cold-chain supply format.',
        },
        {
          stepNumber: 3,
          title: 'Search, Filter Categories, Pick Pack Sizes & Add Quantities',
          audience: 'both',
          whereToGo: 'Category filter bar, Search input, and Product Cards / Matrix rows.',
          whatToPress: 'Click a Category tab or type in the Search bar -> Select the desired Size / Pack Spec button on a product -> Press "+" (or type a number directly) to add packs to your order.',
          instructions: [
            'Use the Category tabs (e.g., Samosa Leaves, Spring Roll Pastry, Samoosas, Pies, Pastries, etc.) or type a product name in the Search box.',
            'If a product comes in multiple pack sizes or specs (e.g. 50s, 100s, Small, Large), tap the exact Pack Size option on that product card first — the wholesale price updates immediately.',
            'Check if a minimum pack quantity (MOQ) is noted on the product card.',
            'Use the "+" / "-" buttons or type the exact number of packs directly into the quantity box.',
            'Watch your live Order Cart update with line totals, total pack count, VAT breakdown, and grand total.',
          ],
          whatHappens:
            'Every selected item appears in your Order Cart summary with its exact pack size, Fresh/Frozen tag, custom contract price, and line subtotal.',
          proTip:
            'Need to adjust or remove an item? Use the "-" button or the Trash/Remove button directly inside your Order Cart panel.',
        },
        {
          stepNumber: 4,
          title: 'Select Your Delivery Date, Cutoff Check & Order Details',
          audience: 'both',
          whereToGo: 'Order Summary / Checkout Panel (right-hand column on Desktop, or bottom Cart Drawer on Mobile).',
          whatToPress: 'Tap "Tomorrow", "In 2 Days", "In 3 Days", or pick a "Custom Date" -> Confirm Branch & Delivery Address -> Toggle Cold-Chain Refrigerated Transit if needed -> Add Bakery/Delivery Notes.',
          instructions: [
            'Choose your Requested Delivery Date using the quick buttons ("Tomorrow", "In 2 Days", "In 3 Days") or select a specific calendar date.',
            `Watch the live Cutoff Notice: ${cutoffSummary}`,
            `Check the MOQ status indicator: ${moqSummary} If your cart is below MOQ, the exact shortfall is shown clearly so you can top up before submitting.`,
            'Verify your Branch and Delivery Address (pre-filled from your store profile).',
            'Check the "Cold-Chain Refrigerated Transit" option if refrigerated vehicle delivery is required.',
            'In "Special Instructions / Bakery Notes", add any receiving bay hours, gate codes, splitting instructions, or special requests for our bakers or driver.',
          ],
          whatHappens:
            'The system validates your ordering window, delivery date cutoff, and minimum order rules automatically before submission so there are no surprises.',
        },
        {
          stepNumber: 5,
          title: 'Submit Order to Bakery & Save/Share Confirmation Receipt',
          audience: 'both',
          whereToGo: 'Bottom of the Order Summary / Checkout Panel.',
          whatToPress: 'Press the primary "Submit Order to Bakery" button -> On the confirmation pop-up, press "Print Order Receipt", "WhatsApp Dispatch", or "View in My Orders".',
          instructions: [
            'Review every line item, pack size, Fresh/Frozen tag, delivery date, and grand total one last time.',
            'Press "Submit Order to Bakery". Wait 1–2 seconds for live confirmation.',
            'A Live Order Confirmation Receipt modal appears displaying your unique Order Number (e.g. ORD-2026-XXXX).',
            'From the confirmation receipt, you can:',
            '• Press "Print Order Receipt" to print or save a PDF copy for your receiving clerk.',
            '• Press "WhatsApp Dispatch" to send the order reference straight to Savouré Dispatch via WhatsApp if you have an urgent note.',
            '• Press "View in My Orders" to watch your order move live through the bakery queue.',
          ],
          whatHappens:
            'Your order is saved permanently in our live ERP, our production team receives an instant notification, and your order appears immediately in "My Orders" with status PENDING.',
        },
      ],
      quickChecklist: [
        'Double-check Fresh Chilled vs. Frozen (-18°C) before submitting.',
        'Verify the exact Pack Size variant on every product line.',
        'Submit before the daily next-day cutoff time if you need delivery tomorrow.',
        'Always wait for the Order Number confirmation screen before closing the app.',
      ],
    },
    {
      id: 'chapter-6-repeat-express',
      number: '06',
      title: '1-Tap Standing Re-Orders & Express Bulk Matrix',
      subtitle: 'Place recurring daily bakery orders in under 15 seconds',
      category: 'Fast Ordering',
      audience: 'both',
      overview:
        'Stores that order similar staple items every day or week do not have to rebuild their cart from scratch. Use 1-Tap Standing Re-Orders or the Express Bulk Matrix to speed up daily replenishment.',
      steps: [
        {
          stepNumber: 1,
          title: 'Use 1-Tap Repeat Standing Order from Home',
          audience: 'both',
          whereToGo: 'Executive Home Hub welcome banner OR the "Repeat Standing Order" subcategory tile.',
          whatToPress: 'Press "Repeat #[Latest Order Number]" on the welcome banner, OR tap the "Repeat Standing Order" tile.',
          instructions: [
            'On the Home screen, tap the "Repeat #[OrderNo]" button right next to "Place New Order".',
            'The portal opens the Order Desk with every product, pack size, Fresh/Frozen format, and quantity from your latest order already loaded into your cart.',
            'Increase, decrease, or remove any line item if today’s store requirements are slightly different.',
            'Confirm your new Delivery Date and press "Submit Order to Bakery".',
          ],
          whatHappens:
            'A brand-new wholesale order is created in seconds with zero manual searching — saving up to 5 minutes every morning.',
        },
        {
          stepNumber: 2,
          title: 'Repeat Any Specific Past Order (e.g. Weekend vs. Weekday Order)',
          audience: 'both',
          whereToGo: 'Top Bar -> "My Orders" -> Find any previous order card.',
          whatToPress: 'Press the "Repeat Order" button on the past order you want to copy.',
          instructions: [
            'Open "My Orders" and locate a past order (for example, last Friday’s larger weekend stock order).',
            'Press "Repeat Order" on that order card.',
            'Adjust any quantities in the Order Desk, select your upcoming delivery date, and press "Submit Order to Bakery".',
          ],
          whatHappens:
            'All items from that specific historical order are cloned into a fresh editable cart.',
        },
        {
          stepNumber: 3,
          title: 'Use Express Bulk Matrix for High-Volume Ordering',
          audience: 'both',
          whereToGo: 'Home -> "Express Bulk Matrix" tile OR inside Order Desk -> View toggle "Express Matrix".',
          whatToPress: 'Press "Express Matrix" at the top of the Order Desk -> Tab or tap straight down the quantity column typing numbers -> Press "Submit Order to Bakery".',
          instructions: [
            'Switch to "Express Matrix" layout to view all SKUs in compact table rows without scrolling past large photos.',
            'Use the Category or Search bar if needed, then enter quantities rapidly row by row.',
            'Review the total packs and delivery date in the checkout summary and press "Submit Order to Bakery".',
          ],
          whatHappens:
            'Ideal for multi-branch buyers or busy store managers placing 10–30 product lines in a single sitting.',
        },
      ],
    },
    {
      id: 'chapter-7-tracking',
      number: '07',
      title: 'Live Order Tracking (My Orders & Active Bakery Queue)',
      subtitle: 'Follow every order live from submission to bakery prep to refrigerated delivery',
      category: 'Orders & Dispatch',
      audience: 'both',
      overview:
        'Never wonder whether your order was received or when the truck left the bakery. Your "My Orders" screen syncs live with Savouré Dispatch so you can see real-time progress at every stage.',
      steps: [
        {
          stepNumber: 1,
          title: 'Open My Orders or Active Bakery Queue',
          audience: 'both',
          whereToGo: 'Top Bar -> "My Orders" OR Home Hub -> "My Orders History" / "Active Bakery Queue" tile.',
          whatToPress: 'Press "My Orders" (shows all orders) or tap "Active Bakery Queue" (jumps straight to live in-progress orders).',
          instructions: [
            'Use the Search box at the top of My Orders to search by Order Number (e.g. ORD-2026) or by product name.',
            'Tap any Status Filter button: "ALL", "PENDING", "ACCEPTED", "PREPARING", "DISPATCHED", or "DELIVERED".',
          ],
          whatHappens:
            'Your order list updates immediately, displaying Order Number, Date Placed, Requested Delivery Date, Supply Format, Line Items, and Current Live Status.',
        },
        {
          stepNumber: 2,
          title: 'Understand Every Live Order Status',
          audience: 'both',
          whereToGo: 'Status badge on every order card in "My Orders".',
          whatToPress: 'Inspect each order card to view item breakdown, quantities, and notes.',
          instructions: [
            '• PENDING — Order has been received by Savouré ERP and is awaiting Dispatch review.',
            '• ACCEPTED — Savouré Dispatch has confirmed your order and scheduled it for production (you receive a push notification!).',
            '• PREPARING — Our bakery team is actively producing, packing, and quality-checking your consignment.',
            '• DISPATCHED — Your order has been loaded onto our refrigerated delivery vehicle and is on its way to your store (you receive a push notification!).',
            '• DELIVERED — Your stock has arrived and been handed over at your premises.',
          ],
          whatHappens:
            'Both Accounts Team and Staff users stay completely informed from baking to arrival without needing to phone for status updates.',
        },
      ],
    },
    {
      id: 'chapter-8-pod',
      number: '08',
      title: 'Delivery Notes & Digital Proof of Delivery (POD)',
      subtitle: 'Inspect incoming manifests and sign digitally on arrival (Accounts Team Login)',
      category: 'Dispatch & Receiving',
      audience: 'ceo',
      overview:
        'Available on Accounts Team logins. When Savouré dispatches your consignment, a digital Delivery Note is automatically linked to your account. You can verify the driver, vehicle registration, and exact quantities, then sign the Digital Proof of Delivery right on your phone or computer.',
      steps: [
        {
          stepNumber: 1,
          title: 'Open Delivery Notes & Filter Pending Deliveries',
          audience: 'ceo',
          whereToGo: 'Executive Home Hub -> "Orders & Dispatch" tab -> "Delivery Notes & POD" tile.',
          whatToPress: 'Tap the "Delivery Notes & POD" tile -> Use the filter tabs ("All", "In Transit", "Delivered") to locate your delivery note.',
          instructions: [
            'Tap "Delivery Notes & POD" on your Home Hub.',
            'Choose "In Transit" to see deliveries currently on the road awaiting your signature, or "Delivered" to review signed historical delivery notes.',
            'Check the Delivery Note Number (e.g. DN-2026-XXXX), Driver Name, Vehicle Registration, and itemized pack quantities delivered.',
          ],
          whatHappens:
            'You see a full live manifest matching the physical cartons arriving at your receiving bay.',
        },
        {
          stepNumber: 2,
          title: 'Sign the Digital Proof of Delivery (POD)',
          audience: 'ceo',
          whereToGo: 'Any Delivery Note marked "In Transit" / awaiting POD.',
          whatToPress: 'Press "Sign Digital POD" -> Enter "Recipient Full Name" -> Sign on the signature box -> Press "Confirm & Save POD Signature".',
          instructions: [
            'Physically count and inspect the cartons/packs received from the Savouré driver.',
            'Press the "Sign Digital POD" button on the Delivery Note.',
            'Type the full name of the person accepting delivery in the "Recipient Full Name" field.',
            'Add any optional delivery remarks (e.g. "All 24 packs received cold & intact" or note any shortage).',
            'Use your finger (phone/tablet) or mouse (computer) to sign clearly inside the white Signature Pad. Press "Clear" if you want to sign again.',
            'Press "Confirm & Save POD Signature".',
          ],
          whatHappens:
            'Your digital signature, recipient name, and exact timestamp are locked onto the Delivery Note, the status updates to DELIVERED, and both your portal and Savouré’s ERP store a permanent signed POD copy.',
        },
      ],
    },
    {
      id: 'chapter-9-invoices-credits',
      number: '09',
      title: 'Tax Invoices, Payments & POP, Credit Notes & Refunds',
      subtitle: 'Access SARS Tax Invoices, submit full or partial payments with Proof of Payment, and view Credit Notes (Accounts Team Login)',
      category: 'Billing & Finance',
      audience: 'ceo',
      overview:
        'Available exclusively on Accounts Team logins (completely hidden from Staff logins). View every SARS-compliant Tax Invoice, submit full or partial EFT/Cash payments with uploaded Proof of Payment (POP) for Savouré Accounts verification, and inspect linked Credit Notes & Refunds.',
      steps: [
        {
          stepNumber: 1,
          title: 'View Tax Invoices & Check Outstanding Balances',
          audience: 'ceo',
          whereToGo: 'Top Bar -> "Invoices" OR Home Hub -> "Tax Invoices" / "Outstanding Balances" tile.',
          whatToPress: 'Press "Invoices" -> Use Status Filter tabs ("ALL", "Paid", "Pending", "Overdue") or type an invoice number in the Search box.',
          instructions: [
            'Open "Invoices" from the top navigation bar or tap "Outstanding Balances" on the Home Hub to jump directly to unpaid/overdue invoices.',
            'Review the top financial summary showing Total Invoiced, Total Paid, Credits Applied, and Current Balance Due.',
            'Inspect each invoice row to see Invoice Number, Issue Date, Due Date, Grand Total, Amount Paid, and Remaining Balance.',
          ],
          whatHappens:
            'You have 24/7 visibility into your exact commercial account balance without waiting for month-end emails.',
        },
        {
          stepNumber: 2,
          title: 'View, Print, or Save a SARS Tax Invoice as PDF',
          audience: 'ceo',
          whereToGo: 'Any invoice card or row inside the "Invoices" workspace.',
          whatToPress: 'Press "View / Print Tax Invoice" -> On the official Tax Invoice preview, press "Print / Save PDF".',
          instructions: [
            'Locate the invoice you need and press "View / Print Tax Invoice".',
            'The official Savouré SARS-compliant Tax Invoice opens showing VAT number, company registration, itemized line breakdown, VAT calculation, EFT banking details, and payment status.',
            'Press "Print / Save PDF" and choose "Save as PDF" (or select your office printer).',
          ],
          whatHappens:
            'You get an instant clean PDF Tax Invoice ready for VAT filing and EFT payment.',
        },
        {
          stepNumber: 3,
          title: 'Submit a Full or Partial Payment with Proof of Payment (POP)',
          audience: 'ceo',
          whereToGo: 'Top Bar -> "Payments" OR Home Hub -> "Submit Payment & POP" tile (or press "Submit Payment / POP" directly on any unpaid invoice).',
          whatToPress: 'Select your Invoice -> Choose "Full Balance" or "Partial Payment" -> Enter Amount & Bank Reference -> Upload Proof of Payment (Photo/PDF) -> Press "Submit Payment for Approval".',
          instructions: [
            'Open the "Payments" tab and copy Savouré’s EFT banking details if needed.',
            'Select the open Tax Invoice you are paying (or choose "On-Account / General Payment").',
            'Choose either "Full Remaining Balance" or "Partial Payment" and type the exact Rand amount you transferred.',
            'Enter the Payment Date, Payment Method (e.g. Bank Transfer / EFT), and your Bank Reference Number.',
            'Tap "Upload Proof of Payment (JPG, PNG, or PDF)" and attach your bank confirmation PDF or phone screenshot.',
            'Press "Submit Payment for Approval".',
          ],
          whatHappens:
            'Your payment submission is logged immediately as PENDING APPROVAL and Savouré’s Admin Accounts team receives an instant notification. Your invoice balance is NOT deducted until Savouré Accounts verifies your Proof of Payment and accepts it — once accepted, the balance updates automatically and you receive a confirmation alert.',
          proTip:
            'You can track every submitted payment under "My Payment Submissions" (Pending Approval, Approved & Credited, or Declined with notes) and view your uploaded POP anytime.',
        },
        {
          stepNumber: 4,
          title: 'Inspect & Print Credit Notes, Original Invoices & Updated Invoices',
          audience: 'ceo',
          whereToGo: 'Home Hub -> "Billing & Finance" -> "Credit Notes & Refunds" tile.',
          whatToPress: 'Tap "Credit Notes & Refunds" -> Filter by "Applied", "Refunded", or "Issued" -> Press "View / Print" on any Credit Note.',
          instructions: [
            'Open "Credit Notes & Refunds" to view every credit note or direct refund issued to your account.',
            'Press "View / Print" on any Credit Note record.',
            'Inside the document viewer, switch freely between the 3 built-in audit tabs:',
            '• "Credit Note" — Official SARS Credit Note showing credited items, VAT adjustment, and reason.',
            '• "Original Invoice" — The initial Tax Invoice before the credit was applied.',
            '• "Updated Invoice" — The revised invoice reflecting the credit deduction and new net balance.',
            'Press the Print button on whichever tab you need to print or save as PDF for your accountant.',
          ],
          whatHappens:
            'Your finance team gets a complete, transparent 3-document audit trail for every return, adjustment, or refund.',
        },
      ],
    },
    {
      id: 'chapter-10-reports',
      number: '10',
      title: 'Executive Reports & Monthly Procurement Statements',
      subtitle: 'Generate, archive, print PDF, and export CSV statements for accounting (Accounts Team Login)',
      category: 'Finance & Analytics',
      audience: 'ceo',
      overview:
        'Available exclusively on Accounts Team logins. Build audited procurement and account statements for any timeframe (Weekly, Monthly, 3 Months, 6 Months, Yearly, or Custom Date Range), save them to your permanent Past Reports Archive, print executive PDFs, or download CSV spreadsheets.',
      steps: [
        {
          stepNumber: 1,
          title: 'Generate a New Procurement Statement',
          audience: 'ceo',
          whereToGo: 'Top Bar -> "Reports" OR Home Hub -> "Reports & Statements" tile.',
          whatToPress: 'Select a Period button ("Weekly", "Monthly", "3 Months", "6 Months", "Yearly", or "Custom Range") -> Press "Generate Report".',
          instructions: [
            'Open the "Reports" tab from the top bar or Home Hub.',
            'Ensure you are on the "Report Generator" sub-tab.',
            'Choose your desired statement period. If you pick "Custom Range", choose your exact Start Date and End Date.',
            'Press the copper "Generate Report" button.',
          ],
          whatHappens:
            'The portal generates an Official Procurement Statement showing Total Wholesale Spend, Total Invoiced, Total Paid, Outstanding Balance, Order Fulfillment Rate, Average Order Value, and a ranked Top Products Purchased table.',
        },
        {
          stepNumber: 2,
          title: 'Archive, Print PDF, or Export to Excel (CSV)',
          audience: 'ceo',
          whereToGo: 'Action buttons directly next to "Generate Report" once a statement is generated.',
          whatToPress: 'Press "Save to Past Reports" (to archive), "Print / PDF" (for branded PDF), or "CSV" (for Excel/bookkeeping spreadsheet).',
          instructions: [
            'Press "Save to Past Reports" to permanently archive a snapshot of that period’s statement in your cloud account.',
            'Press "Print / PDF" to print or save a clean A4 branded PDF statement with Savouré VAT & HALAL certification details.',
            'Press "CSV" to download a spreadsheet file that opens directly in Microsoft Excel, Google Sheets, Pastel, or Xero.',
          ],
          whatHappens:
            'Month-end bookkeeping reconciliation takes under 30 seconds.',
        },
        {
          stepNumber: 3,
          title: 'Retrieve Archived Statements Anytime',
          audience: 'ceo',
          whereToGo: 'Reports workspace -> Switch to the "Past Reports Archive" tab.',
          whatToPress: 'Press "Past Reports Archive" -> Search by report number/date or filter by period -> Press "View" to reopen and print.',
          instructions: [
            'Switch from "Report Generator" to the "Past Reports Archive" sub-tab.',
            'Use the Search box ("Search report #, date, period...") or Period Filter buttons ("All Periods", "WEEKLY", "MONTHLY", "3 MONTHS", "6 MONTHS", "YEARLY").',
            'Open any past statement to review, re-print PDF, or re-export CSV.',
          ],
          whatHappens:
            'Every archived statement stays securely stored and accessible whenever your accountant or auditor requests it.',
        },
      ],
    },
    {
      id: 'chapter-11-push',
      number: '11',
      title: 'Setting Up Instant Phone Push Notifications',
      subtitle: 'Get real-time lock-screen alerts on iPhone, Android & Desktop even when the app is closed',
      category: 'Phone Alerts',
      audience: 'both',
      overview:
        'Turn on Push Notifications once per phone or laptop so Savouré automatically alerts you on your lock screen the instant your order is Accepted, Prepared, Dispatched, or Delivered — plus (for Accounts Team logins) whenever a new Tax Invoice, Credit Note, or Payment Approval is issued.',
      steps: [
        {
          stepNumber: 1,
          title: 'Enable Push Notifications on Your Device',
          audience: 'both',
          whereToGo: 'Top Bar -> "Push Alerts" button OR Home Hub -> "Phone Push Alerts" tile.',
          whatToPress: 'Press "Push Alerts" -> Press "Enable Push on This Device" -> Tap "Allow" when your phone/browser asks for permission.',
          instructions: [
            'IMPORTANT FOR IPHONE USERS: First install the portal to your iPhone Home Screen using Safari (Chapter 02), then open Savouré FROM THE HOME SCREEN ICON before enabling push alerts.',
            'Tap "Push Alerts" in the top bar (or "Phone Push Alerts" on the Home screen).',
            'Press the "Enable Push on This Device" button.',
            'When the iPhone, Android, or Desktop system pop-up asks "Allow notifications?", tap "Allow".',
          ],
          whatHappens:
            'Your phone registers securely with Savouré’s cloud notification service and appears under "Your Registered Devices". You can enable notifications on multiple phones/devices under the same login.',
        },
        {
          stepNumber: 2,
          title: 'iPhone Lock-Screen & Persistent Banner Checklist (Recommended)',
          audience: 'both',
          whereToGo: 'iPhone Settings app -> Notifications -> Savouré.',
          whatToPress: 'Turn ON "Allow Notifications", "Lock Screen", "Notification Centre", and "Banners" -> Set "Banner Style" to "Persistent".',
          instructions: [
            'Open your iPhone Settings app -> tap "Notifications" -> scroll down and tap "Savouré".',
            'Ensure "Allow Notifications" is switched ON.',
            'Ensure all 3 alert locations are ticked: Lock Screen, Notification Centre, and Banners.',
            'Tap "Banner Style" and change it from Temporary to "Persistent" so order alerts never vanish before you read them.',
            'Ensure "Sounds" and "Badges" are ON, and check that Focus / Do Not Disturb is not silencing Savouré.',
          ],
          whatHappens:
            'Every bakery notification wakes your iPhone lock screen clearly and stays visible in your Notification Centre even when the app is completely closed.',
        },
        {
          stepNumber: 3,
          title: 'Choose Which Alerts You Receive & Run the 10-Second Close-App Test',
          audience: 'both',
          whereToGo: 'Inside the "Push Alerts" settings screen.',
          whatToPress: 'Toggle your preferred Alert Categories ON/OFF -> Press "Send Test Push" -> Then press "10s Close-App Test" and immediately lock your phone.',
          instructions: [
            'Choose your preferred alert toggles:',
            '• All Users (Accounts Team & Staff): "Order Updates" (Accepted, Preparing, Dispatched, Delivered) and "Messages & Updates".',
            '• Accounts Team Logins Only: "New Invoices", "Credit Notes & Refunds", and "Payment Confirmations".',
            'Press "Send Test Push" to confirm an immediate test alert arrives.',
            'Press "10s Close-App Test", then IMMEDIATELY swipe/close the app and lock your phone screen. Wait 10 seconds to verify the alert rings through on your locked screen while the app is closed.',
          ],
          whatHappens:
            'You have 100% proof that real-time bakery alerts will reach your phone in the background throughout the day.',
          proTip:
            'Tapping any Savouré push notification on your phone lock screen opens the app directly to the relevant order, invoice, or document.',
        },
      ],
    },
    {
      id: 'chapter-12-support',
      number: '12',
      title: 'Troubleshooting, Daily Checklist & Wholesale Support Desk',
      subtitle: 'Instant answers to common questions and direct contact with Savouré Dispatch',
      category: 'Help & Support',
      audience: 'both',
      overview:
        'Most everyday questions can be resolved in seconds right inside the portal. Use this quick troubleshooting reference or reach Savouré Wholesale Dispatch directly on WhatsApp or email.',
      steps: [
        {
          stepNumber: 1,
          title: 'Refresh Live Data Anytime',
          audience: 'both',
          whereToGo: 'Top-right Account Profile Menu.',
          whatToPress: 'Press your Profile Button -> Press "Refresh Account Data".',
          instructions: [
            'If you just had a new special price loaded, a payment approved, or an order updated while your portal was open, tap your Profile Menu in the top-right corner.',
            'Press "Refresh Account Data" to pull the latest live records from Savouré ERP immediately.',
          ],
          whatHappens:
            'Your catalogue prices, order statuses, delivery notes, invoices, and account balance refresh instantaneously.',
        },
        {
          stepNumber: 2,
          title: 'Contact Savouré Wholesale Dispatch & Accounts Desk',
          audience: 'both',
          whereToGo: 'Home Hub -> "Wholesale Support Desk" tile OR Confirmation Modal -> "WhatsApp Dispatch".',
          whatToPress: `Tap "Wholesale Support Desk" on the Home Hub, message WhatsApp ${supportWhatsApp}, or email ${supportEmail}.`,
          instructions: [
            `WhatsApp & Urgent Dispatch Desk: ${supportWhatsApp} (fastest for urgent order changes, cutoff requests, delivery ETA, or password resets).`,
            `Commercial Accounts & Admin Email: ${supportEmail} (for new staff logins, credit applications, or formal account queries).`,
            'When contacting Dispatch about a specific order, quote your Order Number (e.g. ORD-2026-XXXX) or Invoice Number.',
          ],
          whatHappens:
            'Our commercial wholesale team assists your store immediately.',
        },
      ],
      quickChecklist: [
        `Portal Website: ${portalUrl}`,
        `Ordering Policy: ${orderingWindowSummary}`,
        `Next-Day Cutoff: ${cutoffSummary}`,
        `WhatsApp Dispatch: ${supportWhatsApp} · Email: ${supportEmail}`,
      ],
    },
  ];

  const allFaqs: GuideFaqItem[] = [
    {
      question: 'Why did my login open only Ordering & Tracking without Invoices, Payments or Reports?',
      answer:
        'You signed in with a Staff Ordering Login. Staff logins are intentionally restricted to Ordering and Order Tracking to protect business financial privacy. Sign out via the top-right Profile Menu and sign in with your Accounts Team credentials to access Tax Invoices, Payments & POP, PODs, Credit Notes, and Reports.',
      audience: 'both',
    },
    {
      question: 'Why did my invoice balance not decrease right after I uploaded Proof of Payment?',
      answer:
        'For accurate financial reconciliation, all merchant payment submissions (full or partial) remain in "Pending Approval" status until Savouré Accounts verifies your Proof of Payment against bank receipt and accepts it. Once accepted, your invoice balance deducts automatically and you receive a confirmation notification.',
      audience: 'ceo',
    },
    {
      question: 'Can I still log in to check orders or print invoices if the daily ordering window is closed?',
      answer:
        'Yes! Portal sign-in stays open 24/7. Even if the daily order submission window is temporarily closed, you can still sign in anytime to track deliveries, view past orders, and (for Accounts Team logins) download Tax Invoices, submit payments, and generate Reports.',
      audience: 'both',
    },
    {
      question: 'Why can I not select "Tomorrow" as my delivery date?',
      answer: `${cutoffSummary} Simply select the next available highlighted delivery date on the Order Desk, or message Dispatch on WhatsApp (${supportWhatsApp}) for urgent assistance.`,
      audience: 'both',
    },
    {
      question: 'The "Submit Order to Bakery" button says Minimum Order Quantity (MOQ) is not met — what do I do?',
      answer: `${moqSummary} Check the amber notice inside your Order Cart — it tells you the exact number of packs or Rand amount needed to reach wholesale MOQ.`,
      audience: 'both',
    },
    {
      question: 'Why am I not receiving push notifications on my iPhone when the app is closed?',
      answer:
        'On iPhone, push notifications ONLY work when you add the site to your Home Screen via Safari ("Share -> Add to Home Screen") and open Savouré from that Home Screen icon. Also check iPhone Settings -> Notifications -> Savouré and turn ON Lock Screen, Notification Centre, Banners, and set Banner Style to Persistent. Then run the "10s Close-App Test" inside Push Alerts.',
      audience: 'both',
    },
    {
      question: 'How do I get a PDF copy of an invoice or credit note for my accountant?',
      answer:
        'Sign in with your Accounts Team login, open "Invoices" or "Credit Notes & Refunds", press "View / Print", and press "Print / Save PDF". In your print dialog, select "Save as PDF". For monthly summaries, open "Reports", generate your Monthly statement, and press "Print / PDF" or "CSV".',
      audience: 'ceo',
    },
    {
      question: 'How do I order the same items as yesterday without clicking every product again?',
      answer:
        'On the Executive Home Hub, press the "Repeat #[OrderNo]" button right in the welcome banner (or open "My Orders" and press "Repeat Order" on any previous order). Your cart pre-fills automatically — just check your quantities, pick your new delivery date, and press "Submit Order to Bakery".',
      audience: 'both',
    },
  ];

  // Filter chapters, steps, access matrix & FAQs based on edition
  const editionMatches = (audience: GuideAudience): boolean => {
    if (options.edition === 'complete') return true;
    if (options.edition === 'ceo') return audience === 'both' || audience === 'ceo';
    return audience === 'both' || audience === 'staff';
  };

  const filteredChapters: GuideChapter[] = allChapters
    .filter((ch) => editionMatches(ch.audience))
    .map((ch, idx) => ({
      ...ch,
      number: String(idx + 1).padStart(2, '0'),
      steps: ch.steps
        .filter((st) => editionMatches(st.audience))
        .map((st, sIdx) => ({
          ...st,
          stepNumber: sIdx + 1,
        })),
    }));

  const filteredFaqs = allFaqs.filter((f) => editionMatches(f.audience));
  const totalSteps = filteredChapters.reduce((sum, ch) => sum + ch.steps.length, 0);

  return {
    edition: options.edition,
    editionTitle: meta.title,
    editionSubtitle: meta.subtitle,
    generatedDateLabel: formatSouthAfricanDate(new Date()),
    portalUrl,
    companyName,
    supportPhone,
    supportWhatsApp,
    supportEmail,
    orderingWindowSummary,
    cutoffSummary,
    moqSummary,
    chapters: filteredChapters,
    accessMatrix: MERCHANT_ACCESS_MATRIX,
    faqs: filteredFaqs,
    totalSteps,
  };
}

export function buildWhatsAppWelcomeText(options: MerchantGuideOptions): string {
  const guide = buildMerchantGuideData(options);
  const storeGreeting = options.storeName
    ? `Dear ${options.contactName ? `${options.contactName} (${options.storeName})` : options.storeName},`
    : 'Dear Valued Savouré Merchant Partner,';

  const lines: string[] = [
    `*${guide.companyName}*`,
    `*${guide.editionTitle}*`,
    '',
    storeGreeting,
    '',
    options.customWelcomeNote?.trim()
      ? options.customWelcomeNote.trim()
      : 'Welcome to the Savouré Artisanal Wholesale Merchant Portal! Attached is your complete step-by-step user guide showing every feature, where to go, and what to press.',
    '',
    `*Portal Website:* ${guide.portalUrl}`,
    '_(Tap "Merchant Login" in the top menu and sign in with your assigned username & password)_',
  ];

  if (options.ceoUsername && options.edition !== 'staff') {
    lines.push(`*Accounts Team Username:* ${options.ceoUsername}`);
  }
  if (options.staffUsername && options.edition !== 'ceo') {
    lines.push(`*Staff Ordering Username:* ${options.staffUsername}`);
  }

  lines.push(
    '',
    '*Quick Start in 3 Steps:*',
    '1. Open the portal link above -> tap *Merchant Login* -> enter your username & password.',
    '2. Add to your Phone Home Screen (iPhone Safari: Share -> Add to Home Screen | Android Chrome: ⋮ -> Install App).',
    '3. Tap *Push Alerts* -> *Enable Push on This Device* so you get instant order updates on your lock screen.',
    '',
    `*Ordering Policy:* ${guide.orderingWindowSummary}`,
    `*Next-Day Cutoff:* ${guide.cutoffSummary}`,
    '',
    `Need help? Reply right here on WhatsApp (${guide.supportWhatsApp}) or email ${guide.supportEmail}.`,
    'Warm regards,',
    `*${guide.companyName} Dispatch Desk*`
  );

  return lines.join('\n');
}

export function buildMerchantGuideHtml(
  options: MerchantGuideOptions,
  mode: 'print' | 'standalone' | 'word'
): string {
  const guide = buildMerchantGuideData(options);
  const isWord = mode === 'word';
  const isStandalone = mode === 'standalone';
  const audienceBadgeLabel = (audience: GuideAudience) => {
    if (audience === 'ceo') return 'ACCOUNTS TEAM LOGIN';
    if (audience === 'staff') return 'STAFF LOGIN';
    return 'ACCOUNTS TEAM & STAFF';
  };

  const showAccessMatrix = options.edition === 'complete' || options.edition === 'ceo';

  const tocHtml = guide.chapters
    .map(
      (ch) => `
      <div class="toc-row">
        <a href="#${escapeHtml(ch.id)}" class="toc-link">
          <span class="toc-num">${escapeHtml(ch.number)}</span>
          <span class="toc-title">${escapeHtml(ch.title)}</span>
          <span class="toc-meta">${escapeHtml(ch.steps.length)} steps · ${escapeHtml(audienceBadgeLabel(ch.audience))}</span>
        </a>
      </div>`
    )
    .join('');

  const accessMatrixHtml = showAccessMatrix
    ? `
    <section class="section-block" id="access-matrix">
      <div class="chapter-kicker">ROLE PERMISSIONS COMPARISON</div>
      <h2 class="section-heading">Accounts Team Login vs. Staff Ordering Login</h2>
      <p class="section-lead">Both accounts sign in on the exact same Merchant Login screen. Your username and password automatically determine which workspace opens:</p>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 24%;">Portal Feature</th>
            <th style="width: 34%;">What It Does</th>
            <th style="width: 21%;">Accounts Team Login</th>
            <th style="width: 21%;">Staff Ordering Login</th>
          </tr>
        </thead>
        <tbody>
          ${guide.accessMatrix
            .map(
              (row) => `
            <tr>
              <td><strong>${escapeHtml(row.feature)}</strong></td>
              <td>${escapeHtml(row.whatItDoes)}</td>
              <td class="cell-allow">${escapeHtml(row.ceoAccess)}</td>
              <td class="${row.staffAccess.toLowerCase().includes('hidden') ? 'cell-hidden' : 'cell-allow'}">${escapeHtml(row.staffAccess)}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </section>`
    : '';

  const chaptersHtml = guide.chapters
    .map((ch) => {
      const stepsHtml = ch.steps
        .map(
          (st) => `
        <div class="step-card">
          <div class="step-header">
            <div class="step-title-wrap">
              <span class="step-num">STEP ${escapeHtml(ch.number)}.${escapeHtml(st.stepNumber)}</span>
              <h3 class="step-title">${escapeHtml(st.title)}</h3>
            </div>
            <span class="audience-tag ${st.audience === 'ceo' ? 'tag-ceo' : 'tag-both'}">${escapeHtml(audienceBadgeLabel(st.audience))}</span>
          </div>

          <table class="meta-grid">
            <tr>
              <td class="meta-label">WHERE TO GO</td>
              <td class="meta-val">${escapeHtml(st.whereToGo)}</td>
            </tr>
            <tr>
              <td class="meta-label">WHAT TO PRESS</td>
              <td class="meta-val meta-press">${escapeHtml(st.whatToPress)}</td>
            </tr>
          </table>

          <div class="step-instructions">
            <div class="sub-label">EXACT STEP-BY-STEP INSTRUCTIONS</div>
            <ol>
              ${st.instructions.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
            </ol>
          </div>

          <div class="step-outcome">
            <strong>What happens next:</strong> ${escapeHtml(st.whatHappens)}
          </div>

          ${
            st.proTip
              ? `<div class="step-tip"><strong>Pro Tip:</strong> ${escapeHtml(st.proTip)}</div>`
              : ''
          }
        </div>`
        )
        .join('');

      const checklistHtml = ch.quickChecklist?.length
        ? `
        <div class="chapter-checklist">
          <div class="sub-label">CHAPTER ${escapeHtml(ch.number)} QUICK CHECKLIST</div>
          <ul>
            ${ch.quickChecklist.map((c) => `<li>&#10003; ${escapeHtml(c)}</li>`).join('')}
          </ul>
        </div>`
        : '';

      return `
      <section class="chapter-block" id="${escapeHtml(ch.id)}">
        <div class="chapter-banner">
          <div class="chapter-kicker">CHAPTER ${escapeHtml(ch.number)} · ${escapeHtml(ch.category.toUpperCase())} · ${escapeHtml(audienceBadgeLabel(ch.audience))}</div>
          <h2 class="chapter-title">${escapeHtml(ch.title)}</h2>
          <p class="chapter-subtitle">${escapeHtml(ch.subtitle)}</p>
        </div>
        <p class="chapter-overview">${escapeHtml(ch.overview)}</p>
        ${stepsHtml}
        ${checklistHtml}
      </section>`;
    })
    .join('');

  const faqsHtml = `
    <section class="chapter-block" id="troubleshooting-faq">
      <div class="chapter-banner">
        <div class="chapter-kicker">QUICK ANSWERS &amp; TROUBLESHOOTING</div>
        <h2 class="chapter-title">Frequently Asked Merchant Questions</h2>
        <p class="chapter-subtitle">Fast fixes for login, ordering cutoffs, MOQ notices, PDF invoices, payments &amp; POP, and iPhone push alerts</p>
      </div>
      ${guide.faqs
        .map(
          (faq, idx) => `
        <div class="faq-card">
          <div class="faq-q">Q${idx + 1}. ${escapeHtml(faq.question)}</div>
          <div class="faq-a">${escapeHtml(faq.answer)}</div>
        </div>`
        )
        .join('')}
    </section>
  `;

  const credentialBoxHtml = options.includeCredentialBox
    ? `
    <div class="credential-box">
      <div class="credential-title">MERCHANT PORTAL ACCESS HANDOVER CARD</div>
      <table class="meta-grid">
        <tr>
          <td class="meta-label">STORE / ACCOUNT</td>
          <td class="meta-val"><strong>${escapeHtml(options.storeName || '________________________________________')}</strong>${options.branch ? ` · Branch: ${escapeHtml(options.branch)}` : ''}</td>
        </tr>
        <tr>
          <td class="meta-label">PORTAL LINK</td>
          <td class="meta-val"><strong>${escapeHtml(guide.portalUrl)}</strong> (Tap "Merchant Login")</td>
        </tr>
        ${
          options.edition !== 'staff'
            ? `<tr>
                <td class="meta-label">ACCOUNTS TEAM LOGIN</td>
                <td class="meta-val">Username: <strong>${escapeHtml(options.ceoUsername || '__________________________')}</strong> &nbsp;|&nbsp; Password: <em>[Provided separately via WhatsApp/Dispatch]</em></td>
              </tr>`
            : ''
        }
        ${
          options.edition !== 'ceo'
            ? `<tr>
                <td class="meta-label">STAFF ORDERING LOGIN</td>
                <td class="meta-val">Username: <strong>${escapeHtml(options.staffUsername || '__________________________')}</strong> &nbsp;|&nbsp; Password: <em>[Provided separately via WhatsApp/Dispatch]</em></td>
              </tr>`
            : ''
        }
        <tr>
          <td class="meta-label">DISPATCH SUPPORT</td>
          <td class="meta-val">WhatsApp / Tel: <strong>${escapeHtml(guide.supportWhatsApp)}</strong> &nbsp;·&nbsp; Email: <strong>${escapeHtml(guide.supportEmail)}</strong></td>
        </tr>
      </table>
    </div>`
    : '';

  const personalizedBannerHtml = options.storeName
    ? `
    <div class="prepared-for">
      <div class="prepared-label">PREPARED EXCLUSIVELY FOR</div>
      <div class="prepared-store">${escapeHtml(options.storeName)}</div>
      <div class="prepared-meta">
        ${options.contactName ? `Attention: ${escapeHtml(options.contactName)} · ` : ''}
        ${options.branch ? `Dispatch Branch: ${escapeHtml(options.branch)} · ` : ''}
        Issued: ${escapeHtml(guide.generatedDateLabel)}
      </div>
      ${
        options.customWelcomeNote?.trim()
          ? `<div class="prepared-note">${escapeHtml(options.customWelcomeNote.trim())}</div>`
          : ''
      }
    </div>`
    : options.customWelcomeNote?.trim()
      ? `<div class="prepared-for"><div class="prepared-label">MESSAGE FROM SAVOURÉ DISPATCH</div><div class="prepared-note">${escapeHtml(options.customWelcomeNote.trim())}</div></div>`
      : '';

  const htmlOpenTag = isWord
    ? `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">`
    : `<html lang="en">`;

  const standaloneToolbar = isStandalone
    ? `
    <div class="no-print floating-bar">
      <div class="floating-brand">
        <strong>Savouré Merchant Manual</strong> · ${escapeHtml(guide.editionTitle)}
      </div>
      <button type="button" onclick="window.print()" class="floating-print-btn">Print / Save as PDF</button>
    </div>`
    : '';

  return `<!DOCTYPE html>
${htmlOpenTag}
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(guide.editionTitle)} — ${escapeHtml(guide.companyName)}</title>
  <style>
    @page {
      size: A4;
      margin: 14mm 14mm 16mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #23140C;
      background: #FBF8F4;
      line-height: 1.55;
      font-size: 12.5px;
    }
    .page-shell {
      max-width: 860px;
      margin: 0 auto;
      background: #FFFFFF;
      padding: 36px 40px 48px;
      border-left: 1px solid #E7DDD3;
      border-right: 1px solid #E7DDD3;
    }
    .floating-bar {
      position: sticky;
      top: 0;
      z-index: 50;
      background: #1E0F07;
      color: #FBF7F1;
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      border-bottom: 2px solid #CC8468;
    }
    .floating-brand { font-size: 13px; }
    .floating-print-btn {
      background: #CC8468;
      color: #1E0F07;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .cover-header {
      background: #1E0F07;
      color: #FFFFFF;
      padding: 28px 32px;
      border-radius: 14px;
      border-bottom: 4px solid #CC8468;
      margin-bottom: 22px;
    }
    .brand-eyebrow {
      font-size: 10px;
      letter-spacing: 0.22em;
      text-transform: uppercase;
      color: #E0A282;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .cover-title {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 27px;
      line-height: 1.18;
      margin: 0 0 10px;
      color: #FFFFFF;
    }
    .cover-subtitle {
      font-size: 13px;
      color: #DFCFC3;
      margin: 0 0 18px;
      max-width: 680px;
    }
    .cover-meta-row {
      font-size: 11px;
      color: #E6C7B3;
      border-top: 1px solid rgba(255,255,255,0.14);
      padding-top: 12px;
    }
    .prepared-for {
      background: #FBF7F1;
      border: 1px solid #DEC9B7;
      border-radius: 12px;
      padding: 16px 20px;
      margin-bottom: 18px;
    }
    .prepared-label {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.16em;
      color: #8D5037;
      text-transform: uppercase;
    }
    .prepared-store {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 20px;
      font-weight: 700;
      color: #1E0F07;
      margin: 4px 0 2px;
    }
    .prepared-meta {
      font-size: 11.5px;
      color: #66483B;
    }
    .prepared-note {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid #E7D9CC;
      font-size: 12px;
      color: #362015;
    }
    .policy-strip {
      background: #FFF9F3;
      border: 1px solid #E5CFC0;
      border-radius: 12px;
      padding: 14px 18px;
      margin-bottom: 20px;
    }
    .policy-strip-title {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #8D5037;
      margin-bottom: 6px;
    }
    .policy-item {
      font-size: 11.5px;
      color: #382117;
      margin: 3px 0;
    }
    .credential-box {
      border: 1.5px solid #2B150A;
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 22px;
      background: #FFFFFF;
      break-inside: avoid;
    }
    .credential-title {
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.14em;
      color: #1E0F07;
      margin-bottom: 10px;
    }
    .toc-box {
      background: #FBF7F1;
      border: 1px solid #E5D7CA;
      border-radius: 12px;
      padding: 18px 22px;
      margin-bottom: 26px;
    }
    .toc-heading {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 17px;
      color: #1E0F07;
      margin: 0 0 10px;
    }
    .toc-row {
      border-bottom: 1px solid #EAE0D6;
      padding: 6px 0;
    }
    .toc-row:last-child { border-bottom: none; }
    .toc-link {
      text-decoration: none;
      color: #23140C;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
    }
    .toc-num {
      font-family: monospace;
      font-weight: 700;
      color: #8D5037;
      min-width: 24px;
    }
    .toc-title {
      font-weight: 600;
      flex: 1;
    }
    .toc-meta {
      font-size: 10.5px;
      color: #7A6053;
      white-space: nowrap;
    }
    .section-block, .chapter-block {
      margin-top: 28px;
      padding-top: 10px;
    }
    .chapter-banner {
      border-bottom: 2px solid #1E0F07;
      padding-bottom: 10px;
      margin-bottom: 12px;
      break-after: avoid;
    }
    .chapter-kicker {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.16em;
      color: #8D5037;
      text-transform: uppercase;
    }
    .chapter-title, .section-heading {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 20px;
      color: #1E0F07;
      margin: 4px 0 3px;
    }
    .chapter-subtitle, .section-lead {
      font-size: 12px;
      color: #66483B;
      margin: 0;
    }
    .chapter-overview {
      font-size: 12.5px;
      color: #362015;
      background: #FBF7F1;
      padding: 12px 16px;
      border-radius: 10px;
      border: 1px solid #EADFD4;
      margin: 12px 0 16px;
    }
    .step-card {
      border: 1px solid #DFD3C8;
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 14px;
      background: #FFFFFF;
      break-inside: avoid;
    }
    .step-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 10px;
    }
    .step-title-wrap { flex: 1; }
    .step-num {
      font-family: monospace;
      font-size: 10.5px;
      font-weight: 800;
      color: #8D5037;
      letter-spacing: 0.08em;
      display: block;
    }
    .step-title {
      font-size: 15px;
      font-weight: 700;
      color: #1E0F07;
      margin: 2px 0 0;
    }
    .audience-tag {
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.08em;
      padding: 3px 8px;
      border-radius: 6px;
      white-space: nowrap;
      border: 1px solid #DFD3C8;
    }
    .tag-ceo { background: #1E0F07; color: #E0A282; border-color: #1E0F07; }
    .tag-both { background: #FBF7F1; color: #66483B; }
    .meta-grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
    }
    .meta-grid td {
      padding: 6px 8px;
      border: 1px solid #ECE3DA;
      vertical-align: top;
      font-size: 12px;
    }
    .meta-label {
      width: 132px;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.08em;
      color: #75412E;
      background: #FAF5EF;
      white-space: nowrap;
    }
    .meta-val { color: #23140C; }
    .meta-press { font-weight: 600; color: #1E0F07; }
    .sub-label {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.1em;
      color: #75412E;
      text-transform: uppercase;
      margin-bottom: 6px;
    }
    .step-instructions ol {
      margin: 0 0 10px;
      padding-left: 20px;
    }
    .step-instructions li {
      margin-bottom: 4px;
      color: #2B150A;
    }
    .step-outcome {
      background: #F4F9F5;
      border: 1px solid #CFE3D5;
      border-radius: 8px;
      padding: 8px 12px;
      font-size: 11.8px;
      color: #194227;
      margin-top: 8px;
    }
    .step-tip {
      background: #FFF9F0;
      border: 1px solid #EBD7B8;
      border-radius: 8px;
      padding: 8px 12px;
      font-size: 11.5px;
      color: #5C3A16;
      margin-top: 8px;
    }
    .chapter-checklist {
      background: #FBF7F1;
      border: 1px solid #E2D3C4;
      border-radius: 10px;
      padding: 12px 16px;
      margin-top: 10px;
      break-inside: avoid;
    }
    .chapter-checklist ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .chapter-checklist li {
      font-size: 12px;
      color: #2B150A;
      margin: 4px 0;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 12px;
      font-size: 11.5px;
    }
    .data-table th {
      background: #1E0F07;
      color: #FFFFFF;
      text-align: left;
      padding: 9px 10px;
      font-size: 10.5px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .data-table td {
      border: 1px solid #E4D8CC;
      padding: 8px 10px;
      vertical-align: top;
    }
    .data-table tr:nth-child(even) td {
      background: #FCF9F6;
    }
    .cell-allow {
      color: #166534;
      font-weight: 700;
    }
    .cell-hidden {
      color: #991B1B;
      font-weight: 600;
    }
    .faq-card {
      border: 1px solid #E4D8CC;
      border-radius: 10px;
      padding: 12px 15px;
      margin-bottom: 10px;
      background: #FFFFFF;
      break-inside: avoid;
    }
    .faq-q {
      font-weight: 700;
      color: #1E0F07;
      font-size: 12.5px;
      margin-bottom: 4px;
    }
    .faq-a {
      color: #462D20;
      font-size: 12px;
    }
    .doc-footer {
      margin-top: 32px;
      padding-top: 16px;
      border-top: 2px solid #1E0F07;
      font-size: 11px;
      color: #66483B;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
    }
    @media print {
      body { background: #FFFFFF; }
      .page-shell {
        max-width: 100%;
        padding: 0;
        border: none;
      }
      .no-print { display: none !important; }
      .cover-header { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .data-table th, .tag-ceo, .step-outcome, .step-tip, .prepared-for, .toc-box, .policy-strip {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .chapter-block { page-break-inside: auto; }
      .step-card, .faq-card, .credential-box { page-break-inside: avoid; break-inside: avoid; }
    }
  </style>
</head>
<body>
  ${standaloneToolbar}
  <div class="page-shell">
    <header class="cover-header">
      <div class="brand-eyebrow">${escapeHtml(guide.companyName)} · OFFICIAL OPERATING MANUAL</div>
      <h1 class="cover-title">${escapeHtml(guide.editionTitle)}</h1>
      <p class="cover-subtitle">${escapeHtml(guide.editionSubtitle)}</p>
      <div class="cover-meta-row">
        <strong>Portal URL:</strong> ${escapeHtml(guide.portalUrl)} &nbsp;·&nbsp;
        <strong>Chapters:</strong> ${escapeHtml(guide.chapters.length)} (${escapeHtml(guide.totalSteps)} Detailed Steps) &nbsp;·&nbsp;
        <strong>Issued:</strong> ${escapeHtml(guide.generatedDateLabel)}
      </div>
    </header>

    ${personalizedBannerHtml}
    ${credentialBoxHtml}

    <div class="policy-strip">
      <div class="policy-strip-title">LIVE BAKERY ORDERING POLICY &amp; SUPPORT DESK</div>
      <div class="policy-item"><strong>Ordering Window:</strong> ${escapeHtml(guide.orderingWindowSummary)}</div>
      <div class="policy-item"><strong>Next-Day Cutoff:</strong> ${escapeHtml(guide.cutoffSummary)}</div>
      <div class="policy-item"><strong>Wholesale MOQ:</strong> ${escapeHtml(guide.moqSummary)}</div>
      <div class="policy-item"><strong>Wholesale Support Desk:</strong> WhatsApp / Tel ${escapeHtml(guide.supportWhatsApp)} · Email ${escapeHtml(guide.supportEmail)}</div>
    </div>

    <nav class="toc-box">
      <h2 class="toc-heading">Table of Contents</h2>
      ${tocHtml}
    </nav>

    ${accessMatrixHtml}
    ${chaptersHtml}
    ${faqsHtml}

    <footer class="doc-footer">
      <div><strong>${escapeHtml(guide.companyName)}</strong> · Commercial Wholesale Merchant Portal Manual</div>
      <div>WhatsApp Dispatch: ${escapeHtml(guide.supportWhatsApp)} · ${escapeHtml(guide.supportEmail)}</div>
    </footer>
  </div>
</body>
</html>`;
}
