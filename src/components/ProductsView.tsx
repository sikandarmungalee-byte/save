import React, { useState } from 'react';
import { useERP } from '../context/ERPContext';
import { Product } from '../types/erp';
import { BarcodeScanner } from './BarcodeScanner';
import { SHOWCASE_COLLECTION } from './showcase/showcaseData';
import {
  Package,
  Plus,
  Search,
  Tag,
  Edit2,
  Trash2,
  X,
  Layers,
  FolderPlus,
  Folder,
  ArrowRight,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Barcode,
  Camera,
  Globe,
  Eye,
  EyeOff,
  ExternalLink,
  Upload,
  FileSpreadsheet,
  ClipboardPaste
} from 'lucide-react';

interface BulkProductDraft {
  key: string;
  sku: string;
  name: string;
  category: string;
  packSize: string;
  physicalSize: string;
  unitPrice: string;
  retailPrice: string;
  costPrice: string;
  moq: string;
  barcode: string;
  showcase: boolean;
  description: string;
  packagingType: 'dozen' | 'pack' | 'carton';
}

function parsePriceNumber(raw: string): string {
  if (!raw) return '';
  const cleaned = raw.replace(/[^0-9.,-]/g, '').replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) && num >= 0 ? String(num) : '';
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  if (delimiter !== ',') {
    return line.split(delimiter).map((c) => c.trim().replace(/^["']|["']$/g, ''));
  }
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseBulkProductText(text: string, startingIndex: number): BulkProductDraft[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const drafts: BulkProductDraft[] = [];
  let seq = startingIndex;

  for (const rawLine of lines) {
    let cols: string[] = [];
    if (rawLine.includes('\t')) {
      cols = splitDelimitedLine(rawLine, '\t');
    } else if (rawLine.includes('|')) {
      cols = splitDelimitedLine(rawLine, '|');
    } else if (rawLine.includes(';')) {
      cols = splitDelimitedLine(rawLine, ';');
    } else if (rawLine.includes(',')) {
      cols = splitDelimitedLine(rawLine, ',');
    } else {
      // Support WhatsApp price-list format e.g. "Classic Roti - R45" or "Classic Roti: 45"
      const priceMatch = rawLine.match(/^(.+?)(?:\s*[-–—:]\s*|\s+R\s*)R?\s*(\d+(?:[.,]\d{1,2})?)\s*$/i);
      if (priceMatch) {
        cols = [priceMatch[1].trim(), '', '', priceMatch[2].trim()];
      } else {
        cols = [rawLine];
      }
    }

    const firstLower = (cols[0] || '').toLowerCase();
    if (
      ['name', 'product', 'product name', 'title', 'item', 'sku'].includes(firstLower) &&
      cols.length >= 2
    ) {
      continue; // Skip header row
    }

    const name = (cols[0] || '').trim();
    if (!name) continue;

    // Smart 2-column detection: "Name, Price" vs "Name, Category"
    let category = 'Bakery Specialties';
    let packSize = 'Pack of 12 (1 Dozen)';
    let unitPrice = '';
    let costPrice = '';
    let moq = '';
    let sku = `SKU-${String(seq).padStart(3, '0')}`;
    let barcode = '';

    if (cols.length === 2) {
      const maybePrice = parsePriceNumber(cols[1]);
      if (maybePrice !== '' && /^[\sR$£€\d.,-]+$/i.test(cols[1])) {
        unitPrice = maybePrice;
      } else {
        category = cols[1] || category;
      }
    } else if (cols.length === 3) {
      const col2Price = parsePriceNumber(cols[2]);
      if (col2Price !== '' && /^[\sR$£€\d.,-]+$/i.test(cols[2])) {
        category = cols[1] || category;
        unitPrice = col2Price;
      } else {
        category = cols[1] || category;
        packSize = cols[2] || packSize;
      }
    } else if (cols.length >= 4) {
      category = cols[1] || category;
      packSize = cols[2] || packSize;
      unitPrice = parsePriceNumber(cols[3]);
      if (cols[4]) costPrice = parsePriceNumber(cols[4]);
      if (cols[5]) moq = parsePriceNumber(cols[5]);
      if (cols[6]) sku = cols[6].trim() || sku;
      if (cols[7]) barcode = cols[7].trim();
    }

    drafts.push({
      key: `draft_${Date.now()}_${seq}_${Math.random().toString(36).slice(2, 5)}`,
      sku,
      name,
      category,
      packSize,
      physicalSize: 'Standard',
      unitPrice,
      retailPrice: '',
      costPrice,
      moq,
      barcode,
      showcase: true,
      description: '',
      packagingType: packSize.toLowerCase().includes('carton')
        ? 'carton'
        : packSize.toLowerCase().includes('dozen')
          ? 'dozen'
          : 'pack',
    });
    seq += 1;
  }

  return drafts;
}

interface ProductsViewProps {
  initialTab?: 'catalog' | 'categories';
  initialCategoryFilter?: string;
  initialSearch?: string;
  initialOpenCreate?: boolean;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  initialTab = 'catalog',
  initialCategoryFilter = 'ALL',
  initialSearch = '',
  initialOpenCreate = false,
}) => {
  const {
    products,
    categories,
    createCategory,
    deleteCategory,
    company,
    createProduct,
    bulkCreateProducts,
    updateProduct,
    deleteProduct,
    toggleProductShowcase,
    merchantSettings,
    updateMerchantSettings,
    refreshData
  } = useERP();

  // Active View Tabs: 'catalog' (products table) or 'categories' (dedicated category center)
  const [activeTab, setActiveTab] = useState<'catalog' | 'categories'>(initialTab);

  const [search, setSearch] = useState(initialSearch);
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryFilter);
  const [showcaseFilter, setShowcaseFilter] = useState<'ALL' | 'SHOWCASE' | 'INTERNAL'>('ALL');

  // Product Modal State
  const [isModalOpen, setIsModalOpen] = useState(initialOpenCreate);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isBarcodeScanOpen, setIsBarcodeScanOpen] = useState(false);

  // Bulk Paste / CSV Importer Modal State
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkDrafts, setBulkDrafts] = useState<BulkProductDraft[]>([]);
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [catalogStatusMsg, setCatalogStatusMsg] = useState<string | null>(null);
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [confirmDeleteCategory, setConfirmDeleteCategory] = useState<string | null>(null);

  // Dedicated Category Creator State
  const [categoryInput, setCategoryInput] = useState('');
  const [categoryMsg, setCategoryMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Product Form State (stored as strings so inputs never start with an annoying 0)
  const [form, setForm] = useState({
    sku: '',
    barcode: '',
    name: '',
    category: '',
    customCategoryInput: '',
    packSize: 'Single / Each',
    physicalSize: 'Standard',
    unitPrice: '',
    retailPrice: '',
    costPrice: '',
    vatApplicable: true,
    stockOnHand: '',
    moq: '',
    showcase: true,
    description: '',
    badge: '',
    packagingType: 'dozen' as 'dozen' | 'pack' | 'carton',
  });

  const openCreateModal = (defaultCategory?: string) => {
    setEditingProduct(null);
    const chosenCat = defaultCategory || (categories.length > 0 ? categories[0] : '');
    setForm({
      sku: `SKU-${String(products.length + 1).padStart(3, '0')}`,
      barcode: '',
      name: '',
      category: chosenCat,
      customCategoryInput: '',
      packSize: 'Pack of 12 (1 Dozen)',
      physicalSize: 'Standard',
      unitPrice: '',
      retailPrice: '',
      costPrice: '',
      vatApplicable: true,
      stockOnHand: '',
      moq: '',
      showcase: true,
      description: '',
      badge: '',
      packagingType: 'dozen',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setForm({
      sku: p.sku,
      barcode: p.barcode || '',
      name: p.name,
      category: p.category,
      customCategoryInput: '',
      packSize: p.packSize,
      physicalSize: p.physicalSize,
      unitPrice: p.unitPrice ? String(p.unitPrice) : '',
      retailPrice: p.retailPrice ? String(p.retailPrice) : '',
      costPrice: p.costPrice ? String(p.costPrice) : '',
      vatApplicable: p.vatApplicable,
      stockOnHand: p.stockOnHand ? String(p.stockOnHand) : '',
      moq: p.moq ? String(p.moq) : '',
      showcase: p.showcase !== false,
      description: p.description || '',
      badge: p.badge || '',
      packagingType: (p.packagingType || 'dozen') as 'dozen' | 'pack' | 'carton',
    });
    setIsModalOpen(true);
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = categoryInput.trim();
    if (!trimmed) return;
    setCategoryMsg(null);

    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setCategoryMsg({ type: 'error', text: `Category "${trimmed}" already exists.` });
      return;
    }

    try {
      await createCategory(trimmed);
      setCategoryInput('');
      setCategoryMsg({ type: 'success', text: `Category "${trimmed}" successfully added!` });
      setTimeout(() => setCategoryMsg(null), 3000);
    } catch (err: any) {
      setCategoryMsg({ type: 'error', text: err.message || 'Could not create category' });
    }
  };

  const handleDeleteCategory = async (catToDelete: string) => {
    if (confirmDeleteCategory !== catToDelete) {
      setConfirmDeleteCategory(catToDelete);
      setTimeout(() => {
        setConfirmDeleteCategory((prev) => (prev === catToDelete ? null : prev));
      }, 5000);
      return;
    }
    setConfirmDeleteCategory(null);
    await deleteCategory(catToDelete);
    if (categoryFilter === catToDelete) {
      setCategoryFilter('ALL');
    }
  };

  const buildStarterSavoureDrafts = (): BulkProductDraft[] => {
    const startSeq = products.length + 1;
    return SHOWCASE_COLLECTION.map((item, idx) => ({
      key: `starter_${item.id}_${Date.now()}_${idx}`,
      sku: `SAV-${String(startSeq + idx).padStart(3, '0')}`,
      name: item.name,
      category: item.category,
      packSize: item.packSpec || item.detail || 'Pack of 12',
      physicalSize: item.sizeSpec || 'Standard',
      unitPrice: '',
      retailPrice: '',
      costPrice: '',
      moq: '',
      barcode: '',
      showcase: true,
      description: item.description,
      packagingType: item.packSpec.toLowerCase().includes('dozen') ? 'dozen' : 'pack',
    }));
  };

  const openBulkImportModal = (preloadStarters = false) => {
    setBulkRawText('');
    if (preloadStarters) {
      setBulkDrafts(buildStarterSavoureDrafts());
    } else if (bulkDrafts.length === 0) {
      setBulkDrafts([
        {
          key: `blank_${Date.now()}`,
          sku: `SKU-${String(products.length + 1).padStart(3, '0')}`,
          name: '',
          category: categories[0] || 'Bakery Specialties',
          packSize: 'Pack of 12 (1 Dozen)',
          physicalSize: 'Standard',
          unitPrice: '',
          retailPrice: '',
          costPrice: '',
          moq: '',
          barcode: '',
          showcase: true,
          description: '',
          packagingType: 'dozen',
        },
      ]);
    }
    setIsBulkOpen(true);
  };

  const handleParseBulkText = () => {
    if (!bulkRawText.trim()) return;
    const parsed = parseBulkProductText(bulkRawText, products.length + bulkDrafts.filter((d) => d.name.trim()).length + 1);
    if (parsed.length === 0) return;
    setBulkDrafts((prev) => {
      const nonEmpty = prev.filter((d) => d.name.trim());
      return [...nonEmpty, ...parsed];
    });
    setBulkRawText('');
  };

  const handleBulkCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      const parsed = parseBulkProductText(text, products.length + bulkDrafts.filter((d) => d.name.trim()).length + 1);
      if (parsed.length > 0) {
        setBulkDrafts((prev) => {
          const nonEmpty = prev.filter((d) => d.name.trim());
          return [...nonEmpty, ...parsed];
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const addBlankBulkRow = () => {
    const seq = products.length + bulkDrafts.length + 1;
    setBulkDrafts((prev) => [
      ...prev,
      {
        key: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sku: `SKU-${String(seq).padStart(3, '0')}`,
        name: '',
        category: prev[prev.length - 1]?.category || categories[0] || 'Bakery Specialties',
        packSize: prev[prev.length - 1]?.packSize || 'Pack of 12 (1 Dozen)',
        physicalSize: 'Standard',
        unitPrice: '',
        retailPrice: '',
        costPrice: '',
        moq: '',
        barcode: '',
        showcase: true,
        description: '',
        packagingType: 'dozen',
      },
    ]);
  };

  const updateBulkDraft = (key: string, patch: Partial<BulkProductDraft>) => {
    setBulkDrafts((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const removeBulkDraft = (key: string) => {
    setBulkDrafts((prev) => prev.filter((row) => row.key !== key));
  };

  const handleCommitBulkImport = async () => {
    const valid = bulkDrafts.filter((d) => d.name.trim());
    if (valid.length === 0) return;
    setIsBulkSaving(true);
    try {
      const created = await bulkCreateProducts(
        valid.map((d) => ({
          sku: d.sku.trim(),
          name: d.name.trim(),
          category: d.category.trim() || 'General',
          packSize: d.packSize.trim() || 'Pack of 12 (1 Dozen)',
          physicalSize: d.physicalSize.trim() || 'Standard',
          unitPrice: parseFloat(d.unitPrice) || 0,
          retailPrice:
            d.retailPrice.trim() !== '' && (parseFloat(d.retailPrice) || 0) > 0
              ? parseFloat(d.retailPrice)
              : undefined,
          costPrice: parseFloat(d.costPrice) || 0,
          moq: parseInt(d.moq, 10) || 0,
          barcode: d.barcode.trim() || undefined,
          showcase: d.showcase,
          description: d.description.trim(),
          packagingType: d.packagingType,
          vatApplicable: true,
          stockOnHand: 0,
        }))
      );
      const anyMoq = valid.some((d) => (parseInt(d.moq, 10) || 0) > 0);
      if (anyMoq && !merchantSettings?.enforceMoq) {
        await updateMerchantSettings({ enforceMoq: true });
      }
      setIsBulkOpen(false);
      setBulkDrafts([]);
      setCatalogStatusMsg(`Added ${created.length} product${created.length === 1 ? '' : 's'} and synced to Cloud Firestore.`);
      setTimeout(() => setCatalogStatusMsg(null), 6000);
    } finally {
      setIsBulkSaving(false);
    }
  };

  const handleProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.sku) return;

    // Use custom category if typed in modal, otherwise selected category
    let finalCat = form.category.trim();
    if (form.customCategoryInput.trim()) {
      finalCat = form.customCategoryInput.trim();
      await createCategory(finalCat);
    }
    if (!finalCat) {
      finalCat = 'General';
    }

    const parsedMoq = form.moq ? Math.max(0, Number(form.moq) || 0) : 0;
    const parsedRetail =
      form.retailPrice.trim() !== '' && Number.isFinite(Number(form.retailPrice)) && Number(form.retailPrice) > 0
        ? Math.round(Number(form.retailPrice) * 100) / 100
        : undefined;

    if (editingProduct) {
      const syncedSizes =
        Array.isArray(editingProduct.sizes) && editingProduct.sizes.length > 0
          ? (() => {
              const defaultIdx = editingProduct.sizes.findIndex((s) => s.isDefault);
              const targetIdx = defaultIdx >= 0 ? defaultIdx : 0;
              return editingProduct.sizes.map((s, idx) => {
                if (idx !== targetIdx) return s;
                const copy = { ...s };
                if (parsedRetail !== undefined) copy.retailPrice = parsedRetail;
                else delete copy.retailPrice;
                return copy;
              });
            })()
          : undefined;

      await updateProduct(editingProduct.id, {
        sku: form.sku,
        barcode: form.barcode.trim() || undefined,
        name: form.name,
        category: finalCat,
        packSize: form.packSize,
        physicalSize: form.physicalSize,
        unitPrice: Number(form.unitPrice),
        retailPrice: parsedRetail,
        ...(syncedSizes ? { sizes: syncedSizes } : {}),
        costPrice: Number(form.costPrice),
        vatApplicable: form.vatApplicable,
        stockOnHand: Number(form.stockOnHand),
        moq: parsedMoq,
        showcase: form.showcase,
        description: form.description.trim(),
        badge: form.badge.trim(),
        packagingType: form.packagingType,
      });
    } else {
      await createProduct({
        sku: form.sku,
        barcode: form.barcode.trim() || undefined,
        name: form.name,
        category: finalCat,
        packSize: form.packSize,
        physicalSize: form.physicalSize,
        unitPrice: Number(form.unitPrice),
        retailPrice: parsedRetail,
        costPrice: Number(form.costPrice),
        vatApplicable: form.vatApplicable,
        stockOnHand: Number(form.stockOnHand),
        moq: parsedMoq,
        showcase: form.showcase,
        description: form.description.trim(),
        badge: form.badge.trim(),
        packagingType: form.packagingType,
      });
    }
    if (parsedMoq > 0 && !merchantSettings?.enforceMoq) {
      await updateMerchantSettings({ enforceMoq: true });
    }
    setIsModalOpen(false);
  };

  const filteredProducts = (products || []).filter((p) => {
    if (!p) return false;
    const term = (search || '').toLowerCase().trim();
    const sku = (p.sku || '').toLowerCase();
    const barcode = (p.barcode || '').toLowerCase();
    const name = (p.name || '').toLowerCase();
    const packSize = (p.packSize || '').toLowerCase();
    const category = (p.category || '').toLowerCase();
    const matchesSearch =
      !term ||
      sku.includes(term) ||
      barcode.includes(term) ||
      name.includes(term) ||
      packSize.includes(term) ||
      category.includes(term);
    const matchesCategory = categoryFilter === 'ALL' || (p.category || '') === categoryFilter;

    const isShowcase = p.showcase !== false;
    const matchesShowcase =
      showcaseFilter === 'ALL' ||
      (showcaseFilter === 'SHOWCASE' && isShowcase) ||
      (showcaseFilter === 'INTERNAL' && !isShowcase);

    return matchesSearch && matchesCategory && matchesShowcase;
  });

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-[#171311] border border-[#2C211B] rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#DE9E74]">
                Enterprise Catalog Manager
              </span>
              <span className="text-[#3A2D25]">·</span>
              <span className="text-xs text-[#A69385] font-mono tabular-nums">{products.length} Products</span>
              <span className="text-[#3A2D25]">·</span>
              <span className="text-xs text-[#DE9E74] font-mono tabular-nums">{categories.length} Custom Categories</span>
            </div>
            <h1 className="text-xl font-serif font-bold text-white tracking-tight">
              Products & Category Control
            </h1>
            <p className="text-xs text-[#C5B7AC] mt-1 max-w-2xl leading-relaxed">
              Your own personalized space to define custom product categories (collections) and catalog items. Each category automatically becomes a Product Collection &amp; subtab on your public website.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => openBulkImportModal(false)}
              className="px-3.5 py-2 rounded-lg bg-[#221B17] hover:bg-[#2C211B] border border-[#C98A5B]/40 text-[#F3D2BF] text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#DE9E74]" />
              <span>Bulk Paste / CSV Import</span>
            </button>

            <button
              onClick={() => setActiveTab('categories')}
              className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-xs ${
                activeTab === 'categories'
                  ? 'bg-[#2C211B] border-[#C98A5B] text-[#DE9E74]'
                  : 'bg-[#221B17] border-[#3A2D25] text-[#EDE6DE] hover:bg-[#2C211B]'
              }`}
            >
              <FolderPlus className="w-4 h-4 text-[#DE9E74]" />
              <span>Category Manager ({categories.length})</span>
            </button>

            <button
              onClick={() => openCreateModal()}
              className="px-4 py-2 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add New Product</span>
            </button>
          </div>
        </div>

        {catalogStatusMsg && (
          <div className="mt-4 p-3 rounded-xl bg-emerald-950/40 border border-emerald-700/50 text-xs text-emerald-300 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{catalogStatusMsg}</span>
            </div>
            <button type="button" onClick={() => setCatalogStatusMsg(null)} className="text-emerald-200 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* View Switcher Tabs */}
        <div className="flex items-center gap-2 mt-6 pt-4 border-t border-[#2C211B]">
          <button
            onClick={() => setActiveTab('catalog')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
              activeTab === 'catalog'
                ? 'bg-[#C98A5B] text-[#120F0D] shadow-sm'
                : 'text-[#A69385] hover:text-white hover:bg-[#221B17]'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Product Catalog ({products.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('categories')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
              activeTab === 'categories'
                ? 'bg-[#C98A5B] text-[#120F0D] shadow-sm'
                : 'text-[#A69385] hover:text-white hover:bg-[#221B17]'
            }`}
          >
            <Folder className="w-4 h-4" />
            <span>Categories Workspace ({categories.length})</span>
          </button>
        </div>
      </div>

      {/* TAB 1: DEDICATED CATEGORIES WORKSPACE */}
      {activeTab === 'categories' && (
        <div className="space-y-6">
          {/* Add Category Section */}
          <div className="bg-[#171311] border border-[#2C211B] rounded-2xl p-6">
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-8 h-8 rounded-lg bg-[#221B17] border border-[#3A2D25] flex items-center justify-center text-[#DE9E74]">
                <FolderPlus className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-serif font-bold text-white">Create New Category</h2>
                <p className="text-xs text-[#A69385]">Define any category name for your product lines.</p>
              </div>
            </div>

            <form onSubmit={handleAddCategory} className="max-w-xl">
              <div className="flex gap-2.5">
                <input
                  type="text"
                  required
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  placeholder="e.g. Sourdough Breads, Sweet Pastries, Packaging, Beverages..."
                  className="flex-1 px-4 py-2.5 text-xs bg-[#120F0D] border border-[#2C211B] rounded-xl text-white placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs transition-colors flex items-center gap-1.5 shadow-sm shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Category</span>
                </button>
              </div>

              {categoryMsg && (
                <div
                  className={`text-xs mt-2.5 flex items-center gap-1.5 p-2 rounded-lg ${
                    categoryMsg.type === 'success'
                      ? 'bg-emerald-950/40 text-emerald-300 border border-emerald-800/40'
                      : 'bg-rose-950/40 text-rose-300 border border-rose-800/40'
                  }`}
                >
                  {categoryMsg.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  )}
                  <span>{categoryMsg.text}</span>
                </div>
              )}
            </form>
          </div>

          {/* Categories Grid List */}
          <div>
            <div className="flex items-center justify-between mb-3 px-1">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#DE9E74]">
                Your Custom Categories ({categories.length})
              </h3>
              <span className="text-xs text-[#8A776B]">Click on any card to view items or add new SKU</span>
            </div>

            {categories.length === 0 ? (
              <div className="bg-[#171311] border border-dashed border-[#2C211B] rounded-2xl p-12 text-center">
                <Folder className="w-12 h-12 mx-auto text-[#DE9E74] opacity-40 mb-3" />
                <h4 className="text-base font-serif font-bold text-white">No categories created yet</h4>
                <p className="text-xs text-[#A69385] mt-1 max-w-sm mx-auto">
                  Type a category name in the form above and click "Create Category" to set up your catalog structure.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.map((cat) => {
                  const catProducts = products.filter((p) => p.category === cat);
                  return (
                    <div
                      key={cat}
                      className="bg-[#171311] border border-[#2C211B] rounded-xl p-5 hover:border-[#3A2D25] transition-all flex flex-col justify-between group"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-lg bg-[#221B17] border border-[#3A2D25] flex items-center justify-center text-[#DE9E74]">
                              <Tag className="w-4 h-4" />
                            </div>
                            <div>
                              <h4 className="font-semibold text-white text-sm">{cat}</h4>
                              <div className="text-[11px] text-[#A69385] font-mono mt-0.5">
                                {catProducts.length} product{catProducts.length === 1 ? '' : 's'} assigned
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat)}
                            className={`px-2 py-1 rounded-lg transition-colors text-[11px] font-semibold flex items-center gap-1 ${
                              confirmDeleteCategory === cat
                                ? 'bg-rose-600 text-white'
                                : 'text-[#8A776B] hover:text-rose-400 hover:bg-rose-950/40 opacity-80 group-hover:opacity-100'
                            }`}
                            title="Delete category"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {confirmDeleteCategory === cat && <span>Confirm?</span>}
                          </button>
                        </div>

                        {/* Recent products in this category preview */}
                        {catProducts.length > 0 && (
                          <div className="mt-4 pt-3 border-t border-[#221B17] space-y-1.5">
                            {catProducts.slice(0, 3).map((cp) => (
                              <div key={cp.id} className="text-xs text-[#C5B7AC] flex items-center justify-between">
                                <span className="truncate max-w-[180px]">{cp.name}</span>
                                <span className="font-mono text-[#DE9E74] text-[11px] shrink-0">
                                  {company.currency} {(Number(cp?.unitPrice) || 0).toFixed(2)}
                                </span>
                              </div>
                            ))}
                            {catProducts.length > 3 && (
                              <div className="text-[11px] text-[#8A776B] italic pt-1">
                                + {catProducts.length - 3} more product{catProducts.length - 3 === 1 ? '' : 's'}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="mt-5 pt-3 border-t border-[#2C211B] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCategoryFilter(cat);
                            setActiveTab('catalog');
                          }}
                          className="text-xs text-[#DE9E74] hover:underline flex items-center gap-1 font-medium"
                        >
                          <span>View in Catalog</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          onClick={() => openCreateModal(cat)}
                          className="px-2.5 py-1 rounded bg-[#221B17] hover:bg-[#2C211B] text-[#EDE6DE] text-xs font-medium flex items-center gap-1 transition-colors"
                        >
                          <Plus className="w-3 h-3 text-[#DE9E74]" />
                          <span>Add SKU</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCT CATALOG TABLE & QUICK ADD */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          {/* Quick-Add Product Card for Fast Entry */}
          <div className="bg-[#171311] border border-[#2C211B] rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#DE9E74]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                  Quick Add Product
                </h3>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="text-xs text-[#DE9E74] hover:underline font-medium"
              >
                Open Full Form Modal →
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formElem = e.currentTarget;
                const sku = (formElem.elements.namedItem('quick_sku') as HTMLInputElement).value;
                const name = (formElem.elements.namedItem('quick_name') as HTMLInputElement).value;
                const category = (formElem.elements.namedItem('quick_category') as HTMLSelectElement).value;
                const price = parseFloat((formElem.elements.namedItem('quick_price') as HTMLInputElement).value) || 0;
                const retailRaw = (formElem.elements.namedItem('quick_retail_price') as HTMLInputElement)?.value || '';
                const retailPrice =
                  retailRaw.trim() !== '' && (parseFloat(retailRaw) || 0) > 0
                    ? Math.round(parseFloat(retailRaw) * 100) / 100
                    : undefined;
                const pack = (formElem.elements.namedItem('quick_pack') as HTMLInputElement)?.value || 'Single';

                if (!name || !sku) return;
                createProduct({
                  sku,
                  name,
                  category: category || 'General',
                  unitPrice: price,
                  retailPrice,
                  costPrice: price * 0.5,
                  packSize: pack,
                  physicalSize: 'Standard',
                  vatApplicable: true,
                  stockOnHand: 50,
                });
                formElem.reset();
              }}
              className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-7 gap-2.5 items-end"
            >
              <div>
                <label className="block text-[11px] font-medium text-[#A69385] mb-1">SKU Code</label>
                <input
                  name="quick_sku"
                  type="text"
                  required
                  placeholder={`SKU-${String(products.length + 1).padStart(3, '0')}`}
                  defaultValue={`SKU-${String(products.length + 1).padStart(3, '0')}`}
                  className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white font-mono focus:outline-hidden focus:border-[#C98A5B]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-medium text-[#A69385] mb-1">Product Title</label>
                <input
                  name="quick_name"
                  type="text"
                  required
                  placeholder="e.g. Sourdough Loaf / Chocolate Danish"
                  className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white focus:outline-hidden focus:border-[#C98A5B]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#A69385] mb-1">Category</label>
                <select
                  name="quick_category"
                  className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white focus:outline-hidden focus:border-[#C98A5B]"
                >
                  {categories.length === 0 ? (
                    <option value="General">General</option>
                  ) : (
                    categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#A69385] mb-1">Wholesale ({company.currency})</label>
                <input
                  name="quick_price"
                  type="number"
                  step="0.01"
                  required
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white font-mono focus:outline-hidden focus:border-[#C98A5B]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#DE9E74] mb-1">Sub MOQ ({company.currency})</label>
                <input
                  name="quick_retail_price"
                  type="number"
                  step="0.01"
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white font-mono focus:outline-hidden focus:border-[#C98A5B]"
                />
              </div>

              <div>
                <button
                  type="submit"
                  className="w-full py-2 px-3 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs transition-colors flex items-center justify-center gap-1 shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add SKU</span>
                </button>
              </div>
            </form>
          </div>

          {/* Control Bar: Search & Dynamic Category Filters */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 max-w-2xl">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8A776B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search SKU code, product name, barcode, sizing..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#171311] border border-[#2C211B] rounded-lg text-white placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                />
              </div>

              {/* Showcase Visibility Quick Switcher */}
              <div className="inline-flex p-1 bg-[#120F0D] border border-[#2C211B] rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setShowcaseFilter('ALL')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all ${
                    showcaseFilter === 'ALL'
                      ? 'bg-[#C98A5B] text-[#120F0D] shadow-xs'
                      : 'text-[#A69385] hover:text-white'
                  }`}
                >
                  All ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setShowcaseFilter('SHOWCASE')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all flex items-center gap-1 ${
                    showcaseFilter === 'SHOWCASE'
                      ? 'bg-emerald-600 text-white shadow-xs font-bold'
                      : 'text-emerald-400 hover:text-emerald-300'
                  }`}
                  title="Products published on customer website"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Showcase ({products.filter((p) => p.showcase !== false).length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowcaseFilter('INTERNAL')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all flex items-center gap-1 ${
                    showcaseFilter === 'INTERNAL'
                      ? 'bg-[#2C211B] text-[#EDE6DE] border border-[#3A2D25]'
                      : 'text-[#8A776B] hover:text-white'
                  }`}
                  title="Internal kitchen/unlisted items"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Hidden ({products.filter((p) => p.showcase === false).length})</span>
                </button>
              </div>
            </div>

            {/* Dynamic Category Filter Pills */}
            <div className="flex items-center gap-1.5 p-1 bg-[#171311] border border-[#2C211B] rounded-lg overflow-x-auto">
              <button
                onClick={() => setCategoryFilter('ALL')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  categoryFilter === 'ALL'
                    ? 'bg-[#C98A5B] text-[#120F0D] font-bold shadow-xs'
                    : 'text-[#A69385] hover:text-white'
                }`}
              >
                All Categories
              </button>
              {categories.map((cat) => {
                const count = products.filter((p) => p.category === cat).length;
                return (
                  <button
                    key={cat}
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                      categoryFilter === cat
                        ? 'bg-[#C98A5B] text-[#120F0D] font-bold shadow-xs'
                        : 'text-[#A69385] hover:text-white'
                    }`}
                  >
                    <span>{cat}</span>
                    <span
                      className={`text-[10px] font-mono px-1 rounded ${
                        categoryFilter === cat ? 'bg-[#120F0D]/20 text-[#120F0D]' : 'bg-[#221B17] text-[#8A776B]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Catalog Table */}
          <div className="bg-[#171311] border border-[#2C211B] rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#120F0D] border-b border-[#2C211B] text-[#8A776B] uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4 font-semibold">SKU Code</th>
                    <th className="py-3 px-4 font-semibold">Product Title & Category</th>
                    <th className="py-3 px-4 font-semibold">Pack & Sizing</th>
                    <th className="py-3 px-4 font-semibold text-right">Wholesale Price</th>
                    <th className="py-3 px-4 font-semibold text-right text-[#DE9E74]">Sub MOQ Price</th>
                    <th className="py-3 px-4 font-semibold text-right">Cost Price</th>
                    <th className="py-3 px-4 font-semibold text-right">Gross Margin</th>
                    <th className="py-3 px-4 font-semibold text-center">VAT</th>
                    <th className="py-3 px-4 font-semibold text-center">Website Showcase</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2C211B]">
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-16 text-center text-[#8A776B]">
                        <Package className="w-12 h-12 mx-auto mb-3 opacity-30 text-[#DE9E74]" />
                        <p className="font-serif text-lg text-white font-bold">Catalog is Empty</p>
                        <p className="text-xs text-[#A69385] mt-1 max-w-lg mx-auto">
                          Rebuild your catalog fast: load Savouré&apos;s 4 core products to fill in your prices, paste your product list from Excel/WhatsApp/CSV, or add products one by one.
                        </p>
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openBulkImportModal(true)}
                            className="px-4 py-2 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs transition-colors shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Load Savouré Core Products</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openBulkImportModal(false)}
                            className="px-4 py-2 rounded-lg bg-[#221B17] hover:bg-[#2C211B] border border-[#C98A5B]/40 text-[#F3D2BF] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-[#DE9E74]" />
                            <span>Bulk Paste / CSV Import</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openCreateModal()}
                            className="px-4 py-2 rounded-lg bg-[#221B17] hover:bg-[#2C211B] text-white text-xs font-semibold cursor-pointer"
                          >
                            + Add Single Product
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((p) => {
                      const uPrice = Number(p.unitPrice) || 0;
                      const cPrice = Number(p.costPrice) || 0;
                      const grossMargin = uPrice > 0 ? ((uPrice - cPrice) / uPrice) * 100 : 0;

                      return (
                        <tr key={p.id} className="hover:bg-[#221B17]/60 transition-colors">
                          <td className="py-3 px-4 font-mono font-medium text-[#DE9E74]">
                            <div>{p.sku}</div>
                            {p.barcode ? (
                              <div className="text-[10px] font-mono text-[#A69385] flex items-center gap-1 mt-0.5">
                                {(p.barcode.startsWith('600') || p.barcode.startsWith('601')) && (
                                  <span className="text-emerald-400 font-bold" title="South African Retail Barcode">
                                    🇿🇦
                                  </span>
                                )}
                                <span>{p.barcode}</span>
                              </div>
                            ) : (
                              <span className="text-[10px] text-[#6E5B4F] italic">No Barcode</span>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-semibold text-white">{p.name}</div>
                            <div className="text-[11px] text-[#A69385] flex items-center gap-1.5 mt-0.5">
                              <Tag className="w-3 h-3 text-[#C98A5B]" />
                              <span>{p.category || 'General'}</span>
                              {p.badge && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                  {p.badge}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="text-white">{p.packSize || 'Single'}</div>
                            <div className="text-[11px] text-[#8A776B]">{p.physicalSize || 'Standard'}</div>
                            {Number(p.moq) > 0 && (
                              <span className="inline-block mt-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#C98A5B]/15 text-[#DE9E74] border border-[#C98A5B]/30">
                                MOQ: {p.moq} packs
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right font-mono font-bold text-white tabular-nums">
                            {company.currency} {uPrice.toFixed(2)}
                          </td>

                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                            {p.retailPrice && Number(p.retailPrice) > 0 ? (
                              <span className="text-[#DE9E74]">
                                {company.currency} {Number(p.retailPrice).toFixed(2)}
                              </span>
                            ) : (
                              <span className="text-[#6E5B4F] font-normal">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right font-mono text-[#A69385] tabular-nums">
                            {company.currency} {cPrice.toFixed(2)}
                          </td>

                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            <span className={grossMargin >= 40 ? 'text-emerald-400 font-semibold' : 'text-[#DE9E74]'}>
                              {grossMargin.toFixed(1)}%
                            </span>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-mono ${
                                p.vatApplicable
                                  ? 'bg-[#C98A5B]/15 text-[#DE9E74] border border-[#C98A5B]/30'
                                  : 'bg-[#221B17] text-[#8A776B]'
                              }`}
                            >
                              {p.vatApplicable ? '15%' : '0%'}
                            </span>
                          </td>

                          {/* Website Showcase Toggle Column */}
                          <td className="py-3 px-4 text-center">
                            {p.showcase !== false ? (
                              <button
                                type="button"
                                onClick={() => toggleProductShowcase(p.id)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold hover:bg-emerald-500/25 transition-all cursor-pointer"
                                title="Currently visible on public website. Click to remove from showcase"
                              >
                                <Eye className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Live on Web</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleProductShowcase(p.id)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#221B17] border border-[#3A2D25] text-[#8A776B] text-[11px] font-medium hover:text-white hover:border-[#DE9E74] transition-all cursor-pointer"
                                title="Hidden from website. Click to publish to public showcase"
                              >
                                <EyeOff className="w-3.5 h-3.5" />
                                <span>Hidden</span>
                              </button>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => openEditModal(p)}
                                className="p-1.5 rounded-lg bg-[#221B17] hover:bg-[#2C211B] text-[#EDE6DE] transition-colors"
                                title="Edit Product"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirmDeleteProductId !== p.id) {
                                    setConfirmDeleteProductId(p.id);
                                    setTimeout(() => {
                                      setConfirmDeleteProductId((prev) => (prev === p.id ? null : prev));
                                    }, 5000);
                                    return;
                                  }
                                  setConfirmDeleteProductId(null);
                                  deleteProduct(p.id);
                                }}
                                className={`px-2 py-1.5 rounded-lg transition-colors text-[11px] font-semibold inline-flex items-center gap-1 ${
                                  confirmDeleteProductId === p.id
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-[#221B17] hover:bg-rose-950/80 text-[#8A776B] hover:text-rose-300'
                                }`}
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                {confirmDeleteProductId === p.id && <span>Confirm</span>}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Product Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#171311] border border-[#2C211B] rounded-2xl p-6 sm:p-7 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#2C211B] mb-4">
              <div>
                <h3 className="text-base font-serif font-bold text-white tracking-tight">
                  {editingProduct ? 'Edit Catalog Product' : 'Add New Product SKU'}
                </h3>
                <p className="text-xs text-[#A69385]">Specify SKU code, category, pack counts, and pricing.</p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-[#8A776B] hover:text-white hover:bg-[#221B17]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProductSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#EDE6DE] mb-1">
                    SKU Code <span className="text-[#DE9E74]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="e.g. BRD-001"
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white font-mono focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#EDE6DE] mb-1">
                    Product Title / Name <span className="text-[#DE9E74]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Signature Country Sourdough Batard"
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>
              </div>

              {/* Barcode & Fast Camera Scanner */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-[#EDE6DE]">
                    Barcode / EAN-13 (Optional)
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsBarcodeScanOpen(true)}
                    className="text-[11px] text-[#DE9E74] hover:text-[#f3b58f] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" /> Scan Barcode
                  </button>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    placeholder="e.g. 6009800123012 or standard UPC"
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white font-mono placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                  />
                  {(form.barcode.startsWith('600') || form.barcode.startsWith('601')) && (
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      🇿🇦 SA Barcode
                    </span>
                  )}
                </div>
              </div>

              {/* Category selection or on-the-fly typing */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-[#EDE6DE]">Category / Website Collection</label>
                    <button
                      type="button"
                      onClick={() => {
                        setIsModalOpen(false);
                        setActiveTab('categories');
                      }}
                      className="text-[10px] text-[#DE9E74] hover:underline"
                    >
                      + Manage Collections
                    </button>
                  </div>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white focus:outline-hidden focus:border-[#C98A5B]"
                  >
                    {categories.length === 0 ? (
                      <option value="General">General</option>
                    ) : (
                      categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#EDE6DE] mb-1">
                    Or New Category on-the-fly
                  </label>
                  <input
                    type="text"
                    value={form.customCategoryInput}
                    onChange={(e) => setForm({ ...form, customCategoryInput: e.target.value })}
                    placeholder="Type new category..."
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#EDE6DE] mb-1">Pack Sizing</label>
                  <input
                    type="text"
                    value={form.packSize}
                    onChange={(e) => setForm({ ...form, packSize: e.target.value })}
                    placeholder="e.g. Single, Pack of 6, Box of 12"
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#EDE6DE] mb-1">Physical Sizing / Weight</label>
                  <input
                    type="text"
                    value={form.physicalSize}
                    onChange={(e) => setForm({ ...form, physicalSize: e.target.value })}
                    placeholder="e.g. 800g Loaf, Large 30cm"
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#EDE6DE] mb-1">
                    Wholesale Price ({company.currency}) <span className="text-[#DE9E74]">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="e.g. 85.00"
                    value={form.unitPrice}
                    onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white font-mono placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#DE9E74] mb-1">
                    Sub MOQ Price ({company.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Sub MOQ price"
                    value={form.retailPrice}
                    onChange={(e) => setForm({ ...form, retailPrice: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#C98A5B]/40 rounded-lg text-white font-mono placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#EDE6DE] mb-1">
                    Cost Price ({company.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 42.50"
                    value={form.costPrice}
                    onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white font-mono placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#EDE6DE] mb-1">Stock On Hand</label>
                  <input
                    type="number"
                    placeholder="e.g. 50"
                    value={form.stockOnHand}
                    onChange={(e) => setForm({ ...form, stockOnHand: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white font-mono placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#EDE6DE] mb-1" title="Minimum Order Quantity for Wholesale Merchant Orders">
                    Min Order Qty (MOQ)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0 = Global default"
                    value={form.moq}
                    onChange={(e) => setForm({ ...form, moq: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-[#120F0D] border border-[#2C211B] rounded-lg text-white font-mono placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="vatApplicable"
                  checked={form.vatApplicable}
                  onChange={(e) => setForm({ ...form, vatApplicable: e.target.checked })}
                  className="rounded border-[#2C211B] text-[#C98A5B] focus:ring-[#C98A5B] w-4 h-4 bg-[#120F0D]"
                />
                <label htmlFor="vatApplicable" className="text-xs text-[#EDE6DE] font-medium">
                  Standard VAT Rate Applies (15%)
                </label>
              </div>

              {/* Public Website Showcase & WhatsApp Enquiry Settings */}
              <div className="p-4 rounded-xl bg-[#120F0D] border border-[#2C211B] space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#221B17]">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-semibold text-white">
                      Website Showcase & WhatsApp Ordering
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showcase}
                      onChange={(e) => setForm({ ...form, showcase: e.target.checked })}
                      className="rounded border-[#2C211B] text-emerald-500 focus:ring-emerald-500 w-4 h-4 bg-black/40"
                    />
                    <span className="text-xs font-medium text-emerald-300">
                      Show on Website
                    </span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#A69385] mb-1">
                      Highlight Badge (optional)
                    </label>
                    <input
                      type="text"
                      value={form.badge}
                      onChange={(e) => setForm({ ...form, badge: e.target.value })}
                      placeholder="e.g. Best Seller, Chef Favorite, Signature"
                      className="w-full px-3 py-1.5 text-xs bg-black/40 border border-[#2C211B] rounded-lg text-white placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#A69385] mb-1">
                      Preferred WhatsApp Enquiry Unit
                    </label>
                    <select
                      value={form.packagingType}
                      onChange={(e) => setForm({ ...form, packagingType: e.target.value as any })}
                      className="w-full px-3 py-1.5 text-xs bg-black/40 border border-[#2C211B] rounded-lg text-[#EDE6DE] focus:outline-hidden focus:border-[#C98A5B]"
                    >
                      <option value="dozen">Dozens (12 units per portion)</option>
                      <option value="pack">Packs (Commercial Packets)</option>
                      <option value="carton">Wholesale Cartons / Crates</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#A69385] mb-1">
                    Website Customer Description
                  </label>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Describe pastry texture, flakiness, or rolling strength for website visitors and WhatsApp enquiry prefill..."
                    className="w-full px-3 py-1.5 text-xs bg-black/40 border border-[#2C211B] rounded-lg text-white placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#2C211B]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#A69385] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] text-[#120F0D] font-bold text-xs transition-colors shadow-sm"
                >
                  {editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Paste / CSV Product Importer & Fast Rebuild Modal */}
      {isBulkOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-5xl bg-[#171311] border border-[#2C211B] rounded-2xl p-5 sm:p-6 shadow-2xl my-auto max-h-[92vh] flex flex-col">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#2C211B]">
              <div>
                <h3 className="text-base sm:text-lg font-serif font-bold text-white flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-[#DE9E74]" />
                  <span>Bulk Product Importer &amp; Fast Catalog Rebuild</span>
                </h3>
                <p className="text-xs text-[#A69385] mt-0.5">
                  Paste rows from Excel, Google Sheets, or a WhatsApp price list, upload a CSV, or edit the grid directly and sync all products to Cloud Firestore in one click.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkOpen(false)}
                className="p-1.5 rounded-lg text-[#8A776B] hover:text-white hover:bg-[#221B17]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 overflow-y-auto flex-1 pr-1">
              {/* Quick Paste / CSV Upload Box */}
              <div className="p-4 rounded-xl bg-[#120F0D] border border-[#2C211B] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F3D2BF]">
                    <ClipboardPaste className="w-4 h-4 text-[#DE9E74]" />
                    <span>Paste Price List or Upload CSV</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const starters = buildStarterSavoureDrafts();
                        setBulkDrafts((prev) => {
                          const existingNames = new Set(prev.map((r) => r.name.trim().toLowerCase()));
                          const nonEmpty = prev.filter((r) => r.name.trim());
                          const uniqueStarters = starters.filter((s) => !existingNames.has(s.name.toLowerCase()));
                          return [...nonEmpty, ...uniqueStarters];
                        });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#2C211B] hover:bg-[#3A2D25] border border-[#C98A5B]/40 text-[#DE9E74] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Load Savouré 4 Starter Products</span>
                    </button>
                    <label className="px-3 py-1.5 rounded-lg bg-[#221B17] hover:bg-[#2C211B] border border-[#3A2D25] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#DE9E74]" />
                      <span>Upload .CSV</span>
                      <input type="file" accept=".csv,.txt" onChange={handleBulkCsvUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={bulkRawText}
                  onChange={(e) => setBulkRawText(e.target.value)}
                  placeholder={`Paste lines here (any format works):\nClassic Roti, Traditional Flatbreads, Pack of 12, 45.00, 24.00, 10\nTriangle Samosa Pastry - R38\nSpring Roll Pastry, 42`}
                  className="w-full px-3 py-2 text-xs font-mono bg-[#171311] border border-[#2C211B] rounded-lg text-white placeholder-[#6E5B4F] focus:outline-hidden focus:border-[#C98A5B]"
                />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#8A776B]">
                    Columns supported: <span className="font-mono text-[#C5B7AC]">Name, Category, Pack Size, Price, Cost, MOQ, SKU, Barcode</span> (or just <span className="font-mono text-[#C5B7AC]">Name - RPrice</span>)
                  </span>
                  <button
                    type="button"
                    disabled={!bulkRawText.trim()}
                    onClick={handleParseBulkText}
                    className="px-3.5 py-1.5 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] disabled:opacity-40 text-[#120F0D] font-bold text-xs cursor-pointer shrink-0"
                  >
                    Add Pasted Lines to Grid ↓
                  </button>
                </div>
              </div>

              {/* Editable Spreadsheet Grid */}
              <div className="border border-[#2C211B] rounded-xl overflow-hidden bg-[#120F0D]">
                <div className="px-4 py-2.5 bg-[#1C1613] border-b border-[#2C211B] flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    Products Ready to Import ({bulkDrafts.filter((d) => d.name.trim()).length})
                  </span>
                  <button
                    type="button"
                    onClick={addBlankBulkRow}
                    className="px-2.5 py-1 rounded-md bg-[#2C211B] hover:bg-[#3A2D25] text-[#DE9E74] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Row</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#171311] text-[10px] uppercase tracking-wider text-[#8A776B] border-b border-[#2C211B]">
                      <tr>
                        <th className="py-2 px-2.5">SKU</th>
                        <th className="py-2 px-2.5 min-w-[180px]">Product Name *</th>
                        <th className="py-2 px-2.5 min-w-[130px]">Category</th>
                        <th className="py-2 px-2.5 min-w-[130px]">Pack Size</th>
                        <th className="py-2 px-2.5 w-24">Wholesale ({company.currency})</th>
                        <th className="py-2 px-2.5 w-24 text-[#DE9E74]">Sub MOQ ({company.currency})</th>
                        <th className="py-2 px-2.5 w-24">Cost ({company.currency})</th>
                        <th className="py-2 px-2.5 w-20">MOQ</th>
                        <th className="py-2 px-2.5 text-center">Web</th>
                        <th className="py-2 px-2.5"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#221B17]">
                      {bulkDrafts.map((row) => (
                        <tr key={row.key} className="hover:bg-[#171311]/70">
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={row.sku}
                              onChange={(e) => updateBulkDraft(row.key, { sku: e.target.value })}
                              className="w-24 px-2 py-1.5 text-[11px] font-mono bg-[#171311] border border-[#2C211B] rounded text-[#DE9E74] focus:outline-hidden focus:border-[#C98A5B]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) => updateBulkDraft(row.key, { name: e.target.value })}
                              placeholder="Product name..."
                              className="w-full px-2 py-1.5 text-xs bg-[#171311] border border-[#2C211B] rounded text-white focus:outline-hidden focus:border-[#C98A5B]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={row.category}
                              onChange={(e) => updateBulkDraft(row.key, { category: e.target.value })}
                              placeholder="Category"
                              className="w-full px-2 py-1.5 text-xs bg-[#171311] border border-[#2C211B] rounded text-[#EDE6DE] focus:outline-hidden focus:border-[#C98A5B]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={row.packSize}
                              onChange={(e) => updateBulkDraft(row.key, { packSize: e.target.value })}
                              placeholder="Pack of 12"
                              className="w-full px-2 py-1.5 text-xs bg-[#171311] border border-[#2C211B] rounded text-[#EDE6DE] focus:outline-hidden focus:border-[#C98A5B]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.unitPrice}
                              onChange={(e) => updateBulkDraft(row.key, { unitPrice: e.target.value })}
                              placeholder="0.00"
                              className="w-22 px-2 py-1.5 text-xs font-mono bg-[#171311] border border-[#2C211B] rounded text-white focus:outline-hidden focus:border-[#C98A5B]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.retailPrice}
                              onChange={(e) => updateBulkDraft(row.key, { retailPrice: e.target.value })}
                              placeholder="Optional"
                              className="w-22 px-2 py-1.5 text-xs font-mono bg-[#171311] border border-[#C98A5B]/35 rounded text-[#DE9E74] focus:outline-hidden focus:border-[#C98A5B]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={row.costPrice}
                              onChange={(e) => updateBulkDraft(row.key, { costPrice: e.target.value })}
                              placeholder="0.00"
                              className="w-22 px-2 py-1.5 text-xs font-mono bg-[#171311] border border-[#2C211B] rounded text-[#A69385] focus:outline-hidden focus:border-[#C98A5B]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min="0"
                              value={row.moq}
                              onChange={(e) => updateBulkDraft(row.key, { moq: e.target.value })}
                              placeholder="0"
                              className="w-16 px-2 py-1.5 text-xs font-mono bg-[#171311] border border-[#2C211B] rounded text-[#DE9E74] focus:outline-hidden focus:border-[#C98A5B]"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            <input
                              type="checkbox"
                              checked={row.showcase}
                              onChange={(e) => updateBulkDraft(row.key, { showcase: e.target.checked })}
                              className="w-4 h-4 rounded border-[#2C211B] accent-emerald-500 cursor-pointer"
                              title="Show on public website"
                            />
                          </td>
                          <td className="p-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => removeBulkDraft(row.key)}
                              className="p-1 rounded text-[#8A776B] hover:text-rose-400 hover:bg-rose-950/40"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#2C211B] flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-[#A69385]">
                Every imported product automatically saves to Cloud Firestore and your protected recovery vault.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsBulkOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#A69385] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isBulkSaving || bulkDrafts.filter((d) => d.name.trim()).length === 0}
                  onClick={handleCommitBulkImport}
                  className="px-5 py-2 rounded-lg bg-[#C98A5B] hover:bg-[#DE9E74] disabled:opacity-40 text-[#120F0D] font-bold text-xs transition-colors shadow-sm cursor-pointer"
                >
                  {isBulkSaving
                    ? 'Syncing to Cloud...'
                    : `Import & Sync ${bulkDrafts.filter((d) => d.name.trim()).length} Product${bulkDrafts.filter((d) => d.name.trim()).length === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Barcode Scanner Modal */}
      {isBarcodeScanOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-xl my-auto">
            <BarcodeScanner
              onScan={(scannedBarcode) => {
                setForm((prev) => ({ ...prev, barcode: scannedBarcode.trim() }));
                setIsBarcodeScanOpen(false);
              }}
              onClose={() => setIsBarcodeScanOpen(false)}
              title="Product Barcode Assignment"
              subtitle="Scan any retail barcode, EAN/UPC, or SKU number to assign to this product"
              autoCloseOnScan={true}
            />
          </div>
        </div>
      )}
    </div>
  );
};
