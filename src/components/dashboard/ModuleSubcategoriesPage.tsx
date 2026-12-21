import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { ERPModule, ModuleSubcategory } from './moduleRegistry';
import {
  ArrowLeft,
  ChevronRight,
  Search,
  ArrowRight,
  Sparkles,
  Home,
  CheckCircle2
} from 'lucide-react';

interface ModuleSubcategoriesPageProps {
  module: ERPModule;
  onSelectSubcategory: (subcategoryId: string) => void;
  onBackToDashboard: () => void;
}

export const ModuleSubcategoriesPage: React.FC<ModuleSubcategoriesPageProps> = ({
  module,
  onSelectSubcategory,
  onBackToDashboard,
}) => {
  const erp = useERP();
  const [subSearch, setSubSearch] = useState('');

  const filteredSubcategories = useMemo(() => {
    const q = subSearch.toLowerCase().trim();
    if (!q) return module.subcategories;
    return module.subcategories.filter(
      (s) => s.title.toLowerCase().includes(q) || s.subtitle.toLowerCase().includes(q)
    );
  }, [module, subSearch]);

  const IconComponent = module.icon;
  const moduleBadge = module.badge ? module.badge(erp) : undefined;

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200 bg-white">
      {/* ============================================================ */}
      {/* 1. TOP BREADCRUMB & BACK-TO-DASHBOARD BAR                    */}
      {/* ============================================================ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200">
        <div className="flex items-center gap-2 text-xs sm:text-sm">
          {/* Back to Dashboard Button */}
          <button
            onClick={onBackToDashboard}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-stone-50 text-[#391E0F] hover:text-[#2B150A] border border-stone-200 hover:border-[#CC8468] shadow-xs transition-all font-semibold group"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#CC8468] group-hover:-translate-x-0.5 transition-transform" />
            <span>Dashboard</span>
          </button>

          <ChevronRight className="w-3.5 h-3.5 text-[#CC8468]/50" />

          {/* Breadcrumb Module Title */}
          <span className="font-serif font-bold text-[#2B150A] truncate">
            {module.title}
          </span>
        </div>

        {/* Subcategory Search Input */}
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#CC8468]" />
          <input
            type="search"
            value={subSearch}
            onChange={(e) => setSubSearch(e.target.value)}
            placeholder={`Filter ${module.shortTitle || module.title}...`}
            className="w-full min-h-[44px] sm:min-h-0 bg-white border border-stone-200 focus:border-[#CC8468] focus:ring-1 focus:ring-[#CC8468] rounded-xl pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-xs text-[#2B150A] placeholder-stone-400 outline-none shadow-xs transition-all"
          />
        </div>
      </div>

      {/* ============================================================ */}
      {/* 2. DEDICATED MODULE HERO BANNER (CLEAN WHITE & LUXURY)       */}
      {/* ============================================================ */}
      <div className="rounded-2xl bg-[#FAF7F2]/60 border border-stone-200 p-4 sm:p-6 lg:p-8 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6 relative z-10">
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-5 min-w-0">
            {/* Module Icon Emblem */}
            <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-[#391E0F] border border-[#CC8468]/60 flex items-center justify-center text-[#E0A282] shadow-sm shrink-0">
              <IconComponent className="w-6 h-6 sm:w-8 sm:h-8" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-mono text-stone-500 mb-1">
                <span>Module {String(module.number).padStart(2, '0')}</span>
                {moduleBadge && (
                  <>
                    <span className="text-stone-300">·</span>
                    <span className="font-semibold text-[#9D4D32]">{moduleBadge}</span>
                  </>
                )}
              </div>
              <h1 className="font-serif text-xl sm:text-3xl font-bold text-[#2B150A] tracking-tight leading-tight">
                {module.title}
              </h1>
              <p className="text-xs sm:text-sm text-stone-500 mt-1 max-w-2xl leading-relaxed line-clamp-2 sm:line-clamp-none">
                {module.description}
              </p>
            </div>
          </div>

          {/* Quick Action: Open Primary Subcategory */}
          {module.subcategories.length > 0 && (
            <div className="shrink-0">
              <button
                type="button"
                onClick={() => onSelectSubcategory(module.subcategories[0].id)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-5 py-2.5 rounded-xl bg-[#391E0F] hover:bg-[#2B150A] text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <span className="truncate">Open {module.subcategories[0].title}</span>
                <ArrowRight className="w-4 h-4 text-[#E0A282] shrink-0" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ============================================================ */}
      {/* 3. SUBCATEGORIES SQUARE TILES GRID (WHITE CARDS)             */}
      {/* ============================================================ */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="text-xs uppercase tracking-wider text-[#CC8468] font-bold">
            Choose a Subcategory Tile ({filteredSubcategories.length})
          </div>
          <span className="text-xs text-stone-500 hidden sm:inline">
            Each tile opens its dedicated feature and data records
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5 lg:gap-4">
          {filteredSubcategories.map((sub) => {
            const SubIcon = sub.icon;
            const subBadge = sub.badge ? sub.badge(erp) : undefined;

            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => onSelectSubcategory(sub.id)}
                className="group relative flex flex-col justify-between p-3.5 sm:p-4 lg:p-5 rounded-2xl bg-white border border-stone-200 hover:border-[#CC8468] hover:bg-[#FAF7F2]/40 shadow-2xs hover:shadow-md active:scale-[0.98] transition-all duration-150 cursor-pointer text-left min-h-[116px] sm:min-h-[160px] select-none"
              >
                {/* Subcategory Top: Icon & Badge */}
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#FAF7F2] border border-stone-200 group-hover:border-[#391E0F] group-hover:bg-[#391E0F] flex items-center justify-center text-[#391E0F] group-hover:text-white transition-colors shrink-0">
                    <SubIcon className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                  </div>

                  {subBadge && (
                    <span className="text-[10px] sm:text-[11px] font-mono tabular-nums font-semibold text-[#9D4D32] text-right truncate max-w-[95px]">
                      {subBadge}
                    </span>
                  )}
                </div>

                {/* Subcategory Bottom: Title & Subtitle */}
                <div className="mt-3 sm:mt-4 w-full">
                  <h3 className="font-serif font-bold text-[13px] sm:text-[15px] text-[#2B150A] group-hover:text-[#391E0F] leading-snug tracking-tight">
                    {sub.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-stone-500 leading-snug mt-1 line-clamp-1 sm:line-clamp-2">
                    {sub.subtitle}
                  </p>

                  <div className="hidden sm:flex items-center justify-between pt-2.5 mt-3 border-t border-stone-100 text-[11px] text-stone-400 group-hover:text-[#9D4D32]">
                    <span className="font-medium">Open</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Empty state when filtering */}
        {filteredSubcategories.length === 0 && (
          <div className="text-center py-12 px-4 bg-white rounded-2xl border border-[#E8DDD5] shadow-xs">
            <p className="text-xs text-[#7A685D]">
              No subcategory matches "{subSearch}" in this module.
            </p>
            <button
              onClick={() => setSubSearch('')}
              className="mt-2 text-xs text-[#CC8468] hover:text-[#58341D] underline font-semibold"
            >
              Show all subcategories
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
