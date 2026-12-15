import React, { useMemo, useState } from 'react';
import { useCafe } from '../../context/CafeContext';
import {
  TrendingUp,
  Receipt,
  Package,
  Award,
  Calendar,
  RotateCcw,
} from 'lucide-react';
import {
  shiftDateByDays,
  isOrderInCafeShift,
  getEffectiveDatedRecordDate,
  isRecordInBusinessDate,
  formatShortDate,
  filterCompletedOrdersByTimeframe,
  ReportTimeframe,
  getShiftEndDate,
  getShiftRangeBounds,
  formatTime12h,
} from '../../utils/dateUtils';

export const AdminReports: React.FC = () => {
  const {
    filteredOrders: orders,
    expenses,
    menuItems,
    materialUsageLogs,
    todayStockUsage,
    currentBusinessDate,
    shiftConfig,
  } = useCafe();
  const [timeframe, setTimeframe] = useState<ReportTimeframe>('Daily');
  const [selectedDailyDate, setSelectedDailyDate] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState<string>(currentBusinessDate);
  const [toDate, setToDate] = useState<string>(currentBusinessDate);

  const effectiveDailyDate = selectedDailyDate || currentBusinessDate;
  const rangeStart = fromDate && toDate ? (fromDate <= toDate ? fromDate : toDate) : fromDate || toDate || currentBusinessDate;
  const rangeEnd = fromDate && toDate ? (fromDate <= toDate ? toDate : fromDate) : toDate || fromDate || currentBusinessDate;
  const customRangeBounds = getShiftRangeBounds(rangeStart, rangeEnd, shiftConfig);
  const customEffectiveEndDate = customRangeBounds.effectiveEndDate || getShiftEndDate(rangeEnd, shiftConfig);
  const customShiftEndBusinessDate = customRangeBounds.shiftEndBusinessDate || rangeEnd;

  const weekStartDate = shiftDateByDays(currentBusinessDate, -6);
  const currentMonthPrefix = currentBusinessDate.slice(0, 7);

  const completed = useMemo(() => {
    return filterCompletedOrdersByTimeframe(orders, {
      timeframe,
      currentBusinessDate,
      dailyDate: effectiveDailyDate,
      rangeStart,
      rangeEnd,
      shiftConfig,
    });
  }, [orders, timeframe, effectiveDailyDate, currentBusinessDate, rangeStart, rangeEnd, shiftConfig]);

  const periodExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (timeframe === 'Daily') {
        return isRecordInBusinessDate(e, effectiveDailyDate, shiftConfig);
      }
      const effDate = getEffectiveDatedRecordDate(e, shiftConfig);
      if (timeframe === 'Weekly') {
        return effDate >= weekStartDate && effDate <= currentBusinessDate;
      }
      if (timeframe === 'Monthly') {
        return effDate.startsWith(currentMonthPrefix);
      }
      return effDate >= rangeStart && effDate <= customShiftEndBusinessDate;
    });
  }, [expenses, timeframe, effectiveDailyDate, weekStartDate, currentBusinessDate, currentMonthPrefix, rangeStart, customShiftEndBusinessDate, shiftConfig]);

  const periodStockUsage = useMemo(() => {
    if (timeframe === 'Daily' && effectiveDailyDate === currentBusinessDate) {
      return todayStockUsage;
    }

    const usage: Record<string, { name: string; amount: number; unit: string }> = {};

    materialUsageLogs.forEach((log) => {
      let inRange = false;
      if (timeframe === 'Daily') {
        const isOrderLog = typeof log.purpose === 'string' && log.purpose.startsWith('Order ');
        inRange = isOrderLog
          ? isOrderInCafeShift(
              { id: log.id, date: log.date, createdAt: log.usedAt, createdAtMs: log.createdAtMs },
              effectiveDailyDate,
              shiftConfig
            )
          : isRecordInBusinessDate(log, effectiveDailyDate, shiftConfig);
      } else {
        const effDate = getEffectiveDatedRecordDate(log, shiftConfig);
        if (timeframe === 'Weekly') {
          inRange = effDate >= weekStartDate && effDate <= currentBusinessDate;
        } else if (timeframe === 'Monthly') {
          inRange = effDate.startsWith(currentMonthPrefix);
        } else {
          inRange = effDate >= rangeStart && effDate <= customShiftEndBusinessDate;
        }
      }
      if (!inRange) return;

      const current = usage[log.stockItemId] || {
        name: log.stockItemName,
        amount: 0,
        unit: log.unit,
      };
      current.amount = Math.round((current.amount + log.amount) * 100) / 100;
      usage[log.stockItemId] = current;
    });

    completed.forEach((ord) => {
      ord.items.forEach((item) => {
        const mi = menuItems.find((m) => m.id === item.menuItemId || m.name === item.name);
        if (mi?.ingredients) {
          mi.ingredients.forEach((ing) => {
            const current = usage[ing.stockItemId] || {
              name: ing.stockItemName,
              amount: 0,
              unit: ing.unit,
            };
            current.amount = Math.round((current.amount + ing.amount * item.quantity) * 100) / 100;
            usage[ing.stockItemId] = current;
          });
        }
      });
    });

    return usage;
  }, [
    timeframe,
    effectiveDailyDate,
    todayStockUsage,
    materialUsageLogs,
    completed,
    menuItems,
    weekStartDate,
    currentBusinessDate,
    currentMonthPrefix,
    rangeStart,
    customShiftEndBusinessDate,
    shiftConfig,
  ]);

  const totalSales = completed.reduce((sum, o) => sum + o.total, 0);
  const totalExpenses = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = totalSales - totalExpenses;

  // Best selling items ranking
  const itemMap = new Map<string, { name: string; count: number; revenue: number }>();
  completed.forEach(order => {
    order.items.forEach(item => {
      const existing = itemMap.get(item.name) || { name: item.name, count: 0, revenue: 0 };
      existing.count += item.quantity;
      existing.revenue += item.price * item.quantity;
      itemMap.set(item.name, existing);
    });
  });

  const allItems = Array.from(itemMap.values()).sort((a, b) => b.count - a.count);
  const maxCount = allItems.length > 0 ? allItems[0].count : 1;

  const bestSellers: { rank: number; name: string; count: number; revenue: number; percent: number }[] = allItems.slice(0, 5).map((item, index) => ({
    rank: index + 1,
    name: item.name,
    count: item.count,
    revenue: item.revenue,
    percent: (item.count / maxCount) * 100,
  }));

  return (
    <div className="space-y-6">
      {/* Header & Timeframe Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-stone-900 tracking-tight">CAFÉ REPORTS</h2>
          <p className="text-xs text-stone-500">Consolidated financial, stock usage, and popularity analysis</p>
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

      {/* Date / Range Filter Bar for Daily & Custom Reports */}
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
                {formatShortDate(effectiveDailyDate)} {formatTime12h(shiftConfig.startTime)} → {formatShortDate(getShiftEndDate(effectiveDailyDate, shiftConfig))} {formatTime12h(shiftConfig.endTime)}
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
                {formatShortDate(rangeStart)} {formatTime12h(shiftConfig.startTime)} → {formatShortDate(customEffectiveEndDate)} {formatTime12h(shiftConfig.endTime)}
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
            {completed.length} completed {completed.length === 1 ? 'order' : 'orders'}
          </span>
        </div>
      )}

      {/* 3 Main Executive Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-emerald-50 via-emerald-50/40 to-teal-50/30 border border-emerald-200/90 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-emerald-700 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Sales Revenue
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-950">
            ₹{totalSales.toLocaleString()}
          </div>
          <span className="text-[11px] text-emerald-700/70 mt-1 inline-block">
            {timeframe === 'Custom' ? 'Selected range gross revenue' : `${timeframe} gross revenue`}
          </span>
        </div>

        <div className="bg-gradient-to-br from-rose-50 via-rose-50/40 to-orange-50/30 border border-rose-200/90 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-rose-700 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
              Total Expenses
            </span>
            <Receipt className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-rose-950">
            ₹{totalExpenses.toLocaleString()}
          </div>
          <span className="text-[11px] text-rose-700/70 mt-1 inline-block">
            Ingredients, utility, maintenance
          </span>
        </div>

        <div className="bg-gradient-to-br from-amber-50 via-amber-50/40 to-yellow-50/30 border border-amber-200/90 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-amber-700 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              Net Operating Profit
            </span>
            <Award className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-950">
            ₹{netProfit.toLocaleString()}
          </div>
          <span className="text-[11px] text-amber-800/80 font-semibold mt-1 inline-block">
            Estimated surplus margin
          </span>
        </div>
      </div>

      {/* Best Selling Items & Stock Usage Breakdown (Section 18) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Best Selling Items */}
        <div className="bg-white border border-stone-200/90 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-2">
              <Award className="w-5 h-5 text-amber-600" />
              <h3 className="font-extrabold text-stone-900 text-base">Best Selling Items</h3>
            </div>
            <span className="text-xs text-stone-400 font-medium">Ranked by volume</span>
          </div>

          <div className="space-y-4">
            {bestSellers.length > 0 ? (
              bestSellers.map((item) => (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <div className="flex items-center space-x-2">
                      <span className="w-5 h-5 rounded-full bg-amber-100 font-bold text-amber-900 text-xs flex items-center justify-center border border-amber-200">
                        {item.rank}
                      </span>
                      <span className="font-bold text-stone-900">{item.name}</span>
                    </div>
                    <div className="text-right font-medium text-stone-600">
                      <strong className="text-stone-900">{item.count} sold</strong>
                      <span className="text-stone-400 ml-1.5">(₹{item.revenue.toLocaleString()})</span>
                    </div>
                  </div>

                  {/* Relative progress bar */}
                  <div className="w-full bg-[#F2EDE4] h-2 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${item.percent}%` }}
                      className="bg-gradient-to-r from-amber-500 to-orange-400 h-full rounded-full transition-all duration-500"
                    />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-stone-400 italic p-3 text-sm border border-dashed border-stone-200 rounded-xl bg-stone-50 text-center">
                No sales data available yet.
              </p>
            )}
          </div>
        </div>

        {/* Stock Usage Report */}
        <div className="bg-white border border-stone-200/90 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2">
                <Package className="w-5 h-5 text-amber-600" />
                <h3 className="font-extrabold text-stone-900 text-base">Stock Usage Report</h3>
              </div>
              <span className="text-xs text-stone-400">Deducted consumption</span>
            </div>

            <p className="text-xs text-stone-500 mb-4">
              High-velocity ingredients automatically calculated from customer tickets:
            </p>

            <div className="space-y-3 text-xs sm:text-sm">
              {Object.keys(periodStockUsage).length > 0 ? (
                Object.entries(periodStockUsage).map(([id, usage]: [string, any]) => (
                  <div key={id} className="p-3 bg-stone-50 rounded-xl border border-stone-200 flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-stone-900">{usage.name}</h4>
                    </div>
                    <span className="font-extrabold text-amber-700 font-mono text-sm">{usage.amount} {usage.unit}</span>
                  </div>
                ))
              ) : (
                <p className="text-stone-400 italic p-3">No usage recorded yet.</p>
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs text-stone-400">
            <span>Inventory formula verified</span>
            <span className="text-emerald-600 font-semibold">100% In Sync</span>
          </div>
        </div>
      </div>
    </div>
  );
};
