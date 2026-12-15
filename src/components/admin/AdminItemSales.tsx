import React, { useMemo, useState } from 'react';
import { useCafe } from '../../context/CafeContext';
import { MenuItem } from '../../types';
import {
  ShoppingBag,
  Calendar,
  RotateCcw,
  Search,
  Award,
  TrendingUp,
  Layers,
  ArrowUpDown,
} from 'lucide-react';
import {
  formatShortDate,
  filterCompletedOrdersByTimeframe,
  ReportTimeframe,
  getShiftEndDate,
  getShiftRangeBounds,
  formatTime12h,
} from '../../utils/dateUtils';
import { getMenuItemImage, getOrderItemImage } from '../../utils/menuImages';
import { CustomSelect } from '../common/CustomSelect';

interface ItemSaleSummary {
  key: string;
  name: string;
  category: string;
  brand: 'JB Cafe' | 'KUNAFA';
  unitPrice: number;
  quantitySold: number;
  revenue: number;
  ordersCount: number;
  image: string;
}

export const AdminItemSales: React.FC = () => {
  const {
    filteredOrders: orders,
    menuItems,
    filteredMenuItems,
    currentRole,
    currentBusinessDate,
    shiftConfig,
  } = useCafe();

  const [timeframe, setTimeframe] = useState<ReportTimeframe>('Daily');
  const [selectedDailyDate, setSelectedDailyDate] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState<string>(currentBusinessDate);
  const [toDate, setToDate] = useState<string>(currentBusinessDate);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [brandFilter, setBrandFilter] = useState<'All' | 'JB Cafe' | 'KUNAFA'>(
    currentRole === 'admin_kunafa' ? 'KUNAFA' : 'All'
  );
  const [sortBy, setSortBy] = useState<'qty' | 'revenue' | 'name'>('qty');
  const [showUnsold, setShowUnsold] = useState(false);

  const effectiveDailyDate = selectedDailyDate || currentBusinessDate;
  const rangeStart =
    fromDate && toDate
      ? fromDate <= toDate
        ? fromDate
        : toDate
      : fromDate || toDate || currentBusinessDate;
  const rangeEnd =
    fromDate && toDate
      ? fromDate <= toDate
        ? toDate
        : fromDate
      : toDate || fromDate || currentBusinessDate;
  const customEffectiveEndDate =
    getShiftRangeBounds(rangeStart, rangeEnd, shiftConfig).effectiveEndDate ||
    getShiftEndDate(rangeEnd, shiftConfig);

  const completedOrders = useMemo(() => {
    return filterCompletedOrdersByTimeframe(orders, {
      timeframe,
      currentBusinessDate,
      dailyDate: effectiveDailyDate,
      rangeStart,
      rangeEnd,
      shiftConfig,
    });
  }, [orders, timeframe, currentBusinessDate, effectiveDailyDate, rangeStart, rangeEnd, shiftConfig]);

  const { itemsSummary, availableCategories } = useMemo(() => {
    const menuById = new Map<string, MenuItem>(menuItems.map((m) => [m.id, m]));
    const menuByName = new Map<string, MenuItem>(
      menuItems.map((m) => [m.name.toLowerCase(), m])
    );
    const agg = new Map<
      string,
      ItemSaleSummary & { orderIds: Set<string> }
    >();

    completedOrders.forEach((order) => {
      order.items.forEach((item) => {
        const matchedMenu =
          (item.menuItemId ? menuById.get(item.menuItemId) : undefined) ||
          menuByName.get(item.name.toLowerCase());
        const itemBrand: 'JB Cafe' | 'KUNAFA' =
          matchedMenu?.brand === 'KUNAFA' ? 'KUNAFA' : 'JB Cafe';

        if (currentRole === 'admin_kunafa' && itemBrand !== 'KUNAFA') {
          return;
        }

        const key = matchedMenu?.id || item.name.toLowerCase();
        const existing = agg.get(key);
        if (existing) {
          existing.quantitySold += item.quantity;
          existing.revenue += item.price * item.quantity;
          existing.orderIds.add(order.id);
        } else {
          agg.set(key, {
            key,
            name: matchedMenu?.name || item.name,
            category: matchedMenu?.category || 'Other',
            brand: itemBrand,
            unitPrice: item.price,
            quantitySold: item.quantity,
            revenue: item.price * item.quantity,
            ordersCount: 0,
            orderIds: new Set([order.id]),
            image: matchedMenu
              ? getMenuItemImage(matchedMenu)
              : getOrderItemImage(item, menuItems),
          });
        }
      });
    });

    if (showUnsold) {
      filteredMenuItems.forEach((m) => {
        const key = m.id;
        if (!agg.has(key) && !agg.has(m.name.toLowerCase())) {
          agg.set(key, {
            key,
            name: m.name,
            category: m.category,
            brand: m.brand === 'KUNAFA' ? 'KUNAFA' : 'JB Cafe',
            unitPrice: m.price,
            quantitySold: 0,
            revenue: 0,
            ordersCount: 0,
            orderIds: new Set(),
            image: getMenuItemImage(m),
          });
        }
      });
    }

    const allRows: ItemSaleSummary[] = Array.from(agg.values()).map(
      ({ orderIds, ...rest }) => ({
        ...rest,
        ordersCount: orderIds.size,
      })
    );

    const catSet = new Set<string>(allRows.map((r) => r.category));
    const categories = ['All', ...Array.from(catSet).sort()];

    return { itemsSummary: allRows, availableCategories: categories };
  }, [completedOrders, menuItems, filteredMenuItems, currentRole, showUnsold]);

  const filteredItems = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    return itemsSummary
      .filter((row) => {
        if (brandFilter !== 'All' && row.brand !== brandFilter) return false;
        if (categoryFilter !== 'All' && row.category !== categoryFilter) return false;
        if (queryLower && !row.name.toLowerCase().includes(queryLower)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'revenue') return b.revenue - a.revenue || b.quantitySold - a.quantitySold;
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        return b.quantitySold - a.quantitySold || b.revenue - a.revenue;
      });
  }, [itemsSummary, brandFilter, categoryFilter, searchQuery, sortBy]);

  const totalUnitsSold = filteredItems.reduce((sum, r) => sum + r.quantitySold, 0);
  const soldItemsCount = filteredItems.filter((r) => r.quantitySold > 0).length;
  const totalRevenue = filteredItems.reduce((sum, r) => sum + r.revenue, 0);
  const topItem = useMemo(() => {
    const soldOnly = filteredItems.filter((r) => r.quantitySold > 0);
    if (soldOnly.length === 0) return null;
    return soldOnly.reduce((best, curr) =>
      curr.quantitySold > best.quantitySold ? curr : best
    );
  }, [filteredItems]);
  const maxQty = Math.max(...filteredItems.map((r) => r.quantitySold), 1);

  return (
    <div className="space-y-6 animate-page-enter">
      {/* Header & Timeframe Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-stone-900 tracking-tight">
            ITEM-WISE SALES
          </h2>
          <p className="text-xs text-stone-500">
            Detailed item quantities sold during the {formatTime12h(shiftConfig.startTime)} – {formatTime12h(shiftConfig.endTime)} café shift
          </p>
        </div>

        <div className="flex items-center space-x-1.5 bg-[#F2EDE4] p-1 rounded-xl border border-[#E5DDCF] w-fit">
          {(['Daily', 'Weekly', 'Monthly', 'Custom'] as const).map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                timeframe === tf
                  ? 'bg-amber-100/90 text-amber-950 font-bold border border-amber-300 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Date / Range Filter Bar for Daily & Custom */}
      {(timeframe === 'Daily' || timeframe === 'Custom') && (
        <div className="bg-white border border-stone-200/90 rounded-2xl px-4 py-3 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {timeframe === 'Daily' ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-stone-600">
                <Calendar className="w-4 h-4 text-amber-600" />
                <span>Shift Date:</span>
              </div>
              <input
                type="date"
                value={effectiveDailyDate}
                onChange={(e) => setSelectedDailyDate(e.target.value || null)}
                className="px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold text-stone-800 focus:outline-hidden focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
              />
              <span className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                {formatShortDate(effectiveDailyDate)} {formatTime12h(shiftConfig.startTime)} →{' '}
                {formatShortDate(getShiftEndDate(effectiveDailyDate, shiftConfig))} {formatTime12h(shiftConfig.endTime)}
              </span>
              {selectedDailyDate && selectedDailyDate !== currentBusinessDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDailyDate(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Today</span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-stone-600">
                <Calendar className="w-4 h-4 text-amber-600" />
                <span>Date Range:</span>
              </div>
              <div className="flex items-center gap-2 bg-stone-50 px-3 py-1.5 rounded-xl border border-stone-200">
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="text-xs font-semibold text-stone-800 bg-transparent focus:outline-hidden"
                />
                <span className="text-xs text-stone-400 font-medium">to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="text-xs font-semibold text-stone-800 bg-transparent focus:outline-hidden"
                />
              </div>
              <span className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                {formatShortDate(rangeStart)} {formatTime12h(shiftConfig.startTime)} →{' '}
                {formatShortDate(customEffectiveEndDate)} {formatTime12h(shiftConfig.endTime)}
              </span>
              {(fromDate !== currentBusinessDate || toDate !== currentBusinessDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate(currentBusinessDate);
                    setToDate(currentBusinessDate);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Today</span>
                </button>
              )}
            </div>
          )}

          <span className="text-[11px] font-semibold text-stone-500">
            {completedOrders.length} completed{' '}
            {completedOrders.length === 1 ? 'order' : 'orders'}
          </span>
        </div>
      )}

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-gradient-to-br from-amber-50 via-amber-50/40 to-orange-50/30 border border-amber-200/90 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-amber-700 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              Total Units Sold
            </span>
            <ShoppingBag className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-950">
            {totalUnitsSold.toLocaleString()}
          </div>
          <span className="text-[11px] text-amber-700/80 mt-1 inline-block">
            Total quantity sold
          </span>
        </div>

        <div className="bg-gradient-to-br from-sky-50 via-sky-50/40 to-blue-50/30 border border-sky-200/90 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-sky-700 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              Items Sold
            </span>
            <Layers className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-black text-sky-950">{soldItemsCount}</div>
          <span className="text-[11px] text-sky-700/80 mt-1 inline-block">
            Unique menu items
          </span>
        </div>

        <div className="bg-gradient-to-br from-emerald-50 via-emerald-50/40 to-teal-50/30 border border-emerald-200/90 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-emerald-700 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              Item Revenue
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-950">
            ₹{totalRevenue.toLocaleString()}
          </div>
          <span className="text-[11px] text-emerald-700/80 mt-1 inline-block">
            {timeframe === 'Custom' ? 'Selected range total' : `${timeframe} item sales`}
          </span>
        </div>

        <div className="bg-gradient-to-br from-purple-50 via-purple-50/40 to-indigo-50/30 border border-purple-200/90 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-purple-700 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              Top Selling Item
            </span>
            <Award className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-purple-950 truncate" title={topItem?.name || '—'}>
            {topItem ? topItem.name : '—'}
          </div>
          <span className="text-[11px] text-purple-700/80 mt-1 inline-block">
            {topItem ? `${topItem.quantitySold} sold (₹${topItem.revenue.toLocaleString()})` : 'No sales yet'}
          </span>
        </div>
      </div>

      {/* Search, Category, Brand & Sort Filters */}
      <div className="bg-white border border-stone-200/90 rounded-2xl p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search item name..."
              className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-800 placeholder-stone-400 focus:outline-hidden focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div className="w-full sm:w-44">
            <CustomSelect
              value={categoryFilter}
              onChange={(val) => setCategoryFilter(val)}
              options={availableCategories.map((cat) => ({ value: cat, label: cat === 'All' ? 'All Categories' : cat }))}
              searchable
            />
          </div>

          {currentRole !== 'admin_kunafa' && (
            <div className="flex bg-stone-100 p-1 rounded-xl w-fit">
              {(['All', 'JB Cafe', 'KUNAFA'] as const).map((b) => (
                <button
                  key={b}
                  onClick={() => setBrandFilter(b)}
                  className={`px-3 py-1.5 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                    brandFilter === b
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-500 hover:text-stone-700'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-600 cursor-pointer bg-stone-50 border border-stone-200 px-3 py-1.5 rounded-xl">
            <input
              type="checkbox"
              checked={showUnsold}
              onChange={(e) => setShowUnsold(e.target.checked)}
              className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
            />
            <span>Show 0-sale items</span>
          </label>

          <div className="flex items-center gap-1.5 bg-stone-50 border border-stone-200 rounded-xl p-1">
            <ArrowUpDown className="w-3.5 h-3.5 text-stone-400 ml-1.5" />
            {(
              [
                { id: 'qty', label: 'Most Sold' },
                { id: 'revenue', label: 'Revenue' },
                { id: 'name', label: 'A–Z' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                onClick={() => setSortBy(s.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  sortBy === s.id
                    ? 'bg-white text-amber-900 shadow-xs border border-amber-200'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Item Sales Breakdown Table */}
      <div className="bg-white border border-stone-200/90 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-extrabold text-stone-900 text-base">
              Items Sold Breakdown
            </h3>
            <p className="text-xs text-stone-400">
              Showing {filteredItems.length}{' '}
              {filteredItems.length === 1 ? 'item' : 'items'}
            </p>
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="text-stone-400 italic p-8 text-sm border border-dashed border-stone-200 rounded-xl bg-stone-50 text-center">
            No item sales recorded for the selected shift or filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-stone-400 font-semibold uppercase text-[11px] tracking-wider">
                  <th className="pb-2.5 pr-3">#</th>
                  <th className="pb-2.5 pr-4">Item</th>
                  <th className="pb-2.5 pr-4">Category</th>
                  {currentRole !== 'admin_kunafa' && <th className="pb-2.5 pr-4">Brand</th>}
                  <th className="pb-2.5 pr-4 text-right">Price</th>
                  <th className="pb-2.5 pr-4 text-right">Orders</th>
                  <th className="pb-2.5 pr-4 text-right">Qty Sold</th>
                  <th className="pb-2.5 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-stone-800">
                {filteredItems.map((row, idx) => {
                  const pct = row.quantitySold > 0 ? Math.max(4, Math.round((row.quantitySold / maxQty) * 100)) : 0;
                  return (
                    <tr
                      key={row.key}
                      className="hover:bg-stone-50/80 transition-colors"
                    >
                      <td className="py-3 pr-3 font-bold text-stone-400 text-xs">
                        {idx + 1}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3 min-w-[180px]">
                          <div className="w-9 h-9 rounded-xl bg-white border border-stone-200 p-0.5 shrink-0 flex items-center justify-center shadow-2xs overflow-hidden">
                            <img
                              src={row.image}
                              alt={row.name}
                              className="max-h-full max-w-full object-contain"
                              loading="lazy"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-stone-900 truncate">{row.name}</p>
                            <div className="w-28 bg-[#F2EDE4] h-1.5 rounded-full overflow-hidden mt-1">
                              <div
                                style={{ width: `${pct}%` }}
                                className="bg-gradient-to-r from-amber-500 to-orange-400 h-full rounded-full transition-all duration-300"
                              />
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs text-stone-500 whitespace-nowrap">
                        {row.category}
                      </td>
                      {currentRole !== 'admin_kunafa' && (
                        <td className="py-3 pr-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase ${
                              row.brand === 'KUNAFA'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {row.brand}
                          </span>
                        </td>
                      )}
                      <td className="py-3 pr-4 text-right font-mono text-stone-600 whitespace-nowrap">
                        ₹{row.unitPrice}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-stone-600 whitespace-nowrap">
                        {row.ordersCount}
                      </td>
                      <td className="py-3 pr-4 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-black ${
                            row.quantitySold > 0
                              ? 'bg-amber-100 text-amber-900 border border-amber-200'
                              : 'bg-stone-100 text-stone-400'
                          }`}
                        >
                          {row.quantitySold}
                        </span>
                      </td>
                      <td className="py-3 text-right font-extrabold text-stone-900 font-mono whitespace-nowrap">
                        ₹{row.revenue.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
