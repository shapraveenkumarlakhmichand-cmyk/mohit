import React from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  FileSpreadsheet,
  FileText,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  Users,
  UserCheck,
  X,
} from 'lucide-react';
import { SIDEBAR_NAV_ITEMS } from '../constants/erpConstants';
import { NavTabId } from '../types/erp';

interface SidebarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  businessName: string;
  onLogout: () => void;
}

const TAB_ICONS: Record<NavTabId, React.ComponentType<{ className?: string }>> = {
  [NavTabId.Dashboard]: LayoutDashboard,
  [NavTabId.SalesBilling]: Receipt,
  [NavTabId.Quotations]: FileText,
  [NavTabId.Catalogue]: LayoutGrid,
  [NavTabId.Purchase]: ShoppingBag,
  [NavTabId.CustomersOrders]: Users,
  [NavTabId.StockInventory]: Package,
  [NavTabId.IncomeExpense]: BookOpen,
  [NavTabId.BankOutstanding]: Landmark,
  [NavTabId.StaffWages]: UserCheck,
  [NavTabId.Reports]: BarChart3,
  [NavTabId.GoogleSheetSync]: FileSpreadsheet,
  [NavTabId.Settings]: Settings,
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  isMobileOpen,
  onCloseMobile,
  businessName,
  onLogout,
}) => {
  const handleSelect = (tab: NavTabId) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800 w-[264px]">
      {/* Brand header */}
      <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-50 truncate">
              {businessName.trim() ? businessName : 'MOHIT'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Owner Workspace
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation items */}
      <nav aria-label="Primary ERP Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {SIDEBAR_NAV_ITEMS.map((item) => {
          const Icon = TAB_ICONS[item.id];
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-left text-[13.5px] font-medium flex items-center gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-cyan-400 ${
                isActive
                  ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-500/15 dark:text-cyan-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-50'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive
                    ? 'text-indigo-700 dark:text-cyan-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom owner session action */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-700 dark:hover:text-red-300 flex items-center gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span className="whitespace-nowrap">Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block shrink-0">{sidebarContent}</aside>

      {/* Mobile slide-over drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 dark:bg-black/70 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full max-w-[85vw]">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
