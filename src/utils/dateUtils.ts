/**
 * Cafe operates on a 6:00 PM to next day 6:00 AM shift cycle:
 * - A business shift for date D runs from D 6:00 PM (18:00) to (D + 1) 6:00 AM (06:00).
 * - Daily analytics for shift D remain visible until (D + 1) 11:59 AM,
 *   and reset at (D + 1) 12:00 PM (noon) when the next business date (D + 1) begins.
 *
 * Example:
 * - 14/12/2026 6:00 PM to 15/12/2026 6:00 AM -> sales belong to business date 2026-12-14.
 * - Viewing daily analytics from 14/12/2026 6:00 PM until 15/12/2026 11:59 AM
 *   shows the 14/12 6:00 PM – 15/12 6:00 AM shift data.
 * - At 15/12/2026 12:00 PM (right after 11:59 AM), business date becomes 2026-12-15
 *   and daily analytics reset.
 */

export function formatLocalDateStr(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftDateByDays(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return formatLocalDateStr(dt);
}

export function getCafeBusinessDate(d: Date = new Date()): string {
  const target = new Date(d);
  if (target.getHours() < 12) {
    // 12:00 AM through 11:59:59 AM still belongs to the previous day's evening shift
    target.setDate(target.getDate() - 1);
  }
  return formatLocalDateStr(target);
}

export function getCafeYesterdayDate(d: Date = new Date()): string {
  return shiftDateByDays(getCafeBusinessDate(d), -1);
}

/**
 * Returns YYMMDD prefix for order numbers based on cafe business date (e.g. 261214).
 */
export function getCafeOrderPrefix(d: Date = new Date()): string {
  const dateStr = getCafeBusinessDate(d);
  const [year, month, day] = dateStr.split('-');
  return `${year.slice(-2)}${month}${day}`;
}

/**
 * Returns YYMMDD prefix for order numbers based on the system's current calendar date.
 */
export function getSystemOrderPrefix(d: Date = new Date()): string {
  const dateStr = formatLocalDateStr(d);
  const [year, month, day] = dateStr.split('-');
  return `${year.slice(-2)}${month}${day}`;
}

/**
 * Parses YYMMDD + sequence order numbers (e.g. "261214107" -> { prefix: 261214, seq: 107 }).
 */
export function parseOrderNumberParts(orderNumber?: string): { prefix: number; seq: number } | null {
  if (!orderNumber) return null;
  const clean = orderNumber.replace(/[^0-9]/g, '');
  if (clean.length >= 7) {
    return {
      prefix: parseInt(clean.slice(0, 6), 10) || 0,
      seq: parseInt(clean.slice(6), 10) || 0,
    };
  }
  return null;
}

/**
 * Sorts orders newest-first by exact creation timestamp, falling back to (YYMMDD prefix, sequence number).
 * Prevents 9-digit order numbers (seq >= 100) from sorting ahead of newer 8-digit order numbers (seq 10-99).
 */
export function compareOrdersNewestFirst(
  a: { id?: string; orderNumber?: string; date?: string; createdAt?: string; createdAtMs?: number },
  b: { id?: string; orderNumber?: string; date?: string; createdAt?: string; createdAtMs?: number }
): number {
  const tsA = a.createdAtMs ?? extractRecordTimestampMs(a.id, a.createdAt);
  const tsB = b.createdAtMs ?? extractRecordTimestampMs(b.id, b.createdAt);
  if (tsA !== null && tsB !== null && tsA !== tsB) {
    return tsB - tsA;
  }

  const partsA = parseOrderNumberParts(a.orderNumber);
  const partsB = parseOrderNumberParts(b.orderNumber);
  if (partsA && partsB) {
    if (partsB.prefix !== partsA.prefix) {
      return partsB.prefix - partsA.prefix;
    }
    if (partsB.seq !== partsA.seq) {
      return partsB.seq - partsA.seq;
    }
  }

  if (a.date && b.date && a.date !== b.date) {
    return b.date.localeCompare(a.date);
  }
  const numA = parseInt((a.orderNumber || '').replace(/[^0-9]/g, ''), 10) || 0;
  const numB = parseInt((b.orderNumber || '').replace(/[^0-9]/g, ''), 10) || 0;
  return numB - numA;
}

/**
 * Returns [startMs, endMs] for a business date's 6:00 PM to next-day 6:00 AM shift.
 */
export function getCafeShiftBounds(businessDateStr: string): { startMs: number; endMs: number } {
  const [y, m, day] = businessDateStr.split('-').map(Number);
  const startMs = new Date(y, m - 1, day, 18, 0, 0, 0).getTime();
  const endMs = new Date(y, m - 1, day + 1, 6, 0, 59, 999).getTime();
  return { startMs, endMs };
}

/**
 * Extracts exact epoch milliseconds from generated document IDs (e.g. ord-1765716600000-1, exp-1765..., use-1765...)
 * or ISO datetime strings.
 */
export function extractRecordTimestampMs(id?: string, fallbackDateTime?: string): number | null {
  if (id) {
    const match = id.match(/(?:^|-)(\d{12,13})(?:-|$)/);
    if (match) {
      const ts = Number(match[1]);
      if (Number.isFinite(ts) && ts > 1_500_000_000_000) {
        return ts;
      }
    }
  }
  if (fallbackDateTime && (fallbackDateTime.includes('T') || /\d{4}-\d{2}-\d{2}/.test(fallbackDateTime))) {
    const parsed = Date.parse(fallbackDateTime);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return null;
}

export function parseTimeHourMinute(timeStr?: string): { hour: number; minute: number } | null {
  if (!timeStr) return null;
  if (timeStr.includes('T') || /\d{4}-\d{2}-\d{2}/.test(timeStr)) {
    const d = new Date(timeStr);
    if (!Number.isNaN(d.getTime())) {
      return { hour: d.getHours(), minute: d.getMinutes() };
    }
  }
  const match = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  let hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  const upper = timeStr.toUpperCase();
  if (upper.includes('PM') && hour < 12) hour += 12;
  if (upper.includes('AM') && hour === 12) hour = 0;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export function isTimeWithinCafeHours(hour: number, minute: number = 0): boolean {
  return hour >= 18 || hour < 6 || (hour === 6 && minute === 0);
}

/**
 * Checks whether an order belongs strictly to the given businessDate's 6:00 PM – next day 6:00 AM shift.
 */
export function isOrderInCafeShift(
  order: { id?: string; date?: string; createdAt?: string; createdAtMs?: number },
  businessDateStr: string
): boolean {
  const ts = order.createdAtMs ?? extractRecordTimestampMs(order.id, order.createdAt);
  if (ts !== null) {
    const { startMs, endMs } = getCafeShiftBounds(businessDateStr);
    return ts >= startMs && ts <= endMs;
  }

  if (order.date !== businessDateStr) return false;
  const hm = parseTimeHourMinute(order.createdAt);
  if (!hm) return true;
  return isTimeWithinCafeHours(hm.hour, hm.minute);
}

/**
 * Checks whether an order falls within the cafe's 6:00 PM – 6:00 AM operating hours.
 */
export function isOrderWithinCafeShiftHours(order: {
  id?: string;
  createdAt?: string;
  createdAtMs?: number;
}): boolean {
  const ts = order.createdAtMs ?? extractRecordTimestampMs(order.id, order.createdAt);
  if (ts !== null) {
    const d = new Date(ts);
    return isTimeWithinCafeHours(d.getHours(), d.getMinutes());
  }
  const hm = parseTimeHourMinute(order.createdAt);
  if (!hm) return true;
  return isTimeWithinCafeHours(hm.hour, hm.minute);
}

/**
 * Resolves the cafe business date (YYYY-MM-DD) for an order under the 12:00 PM reset cycle.
 */
export function getOrderShiftBusinessDate(order: {
  id?: string;
  date?: string;
  createdAt?: string;
  createdAtMs?: number;
}): string {
  const ts = order.createdAtMs ?? extractRecordTimestampMs(order.id, order.createdAt);
  if (ts !== null) {
    return getCafeBusinessDate(new Date(ts));
  }
  return order.date || getCafeBusinessDate();
}

/**
 * Resolves local hour (0-23) of an order for hourly velocity charts.
 */
export function getOrderHour(order: {
  id?: string;
  createdAt?: string;
  completedAt?: string;
  createdAtMs?: number;
}): number {
  const ts = order.createdAtMs ?? extractRecordTimestampMs(order.id, order.createdAt);
  if (ts !== null) {
    return new Date(ts).getHours();
  }
  const hm = parseTimeHourMinute(order.completedAt || order.createdAt);
  return hm ? hm.hour : -1;
}

/**
 * Resolves effective business date for Expense / MaterialUsageRecord, accounting for legacy >= 5 PM shift-ahead records.
 */
export function getEffectiveDatedRecordDate(record: {
  id?: string;
  date?: string;
  createdAtMs?: number;
}): string {
  if (record.createdAtMs !== undefined) {
    return record.date || getCafeBusinessDate(new Date(record.createdAtMs));
  }
  const ts = extractRecordTimestampMs(record.id);
  if (ts !== null) {
    const d = new Date(ts);
    if (d.getHours() >= 17) {
      const nextCal = new Date(d);
      nextCal.setDate(nextCal.getDate() + 1);
      if (record.date === formatLocalDateStr(nextCal)) {
        return formatLocalDateStr(d);
      }
    }
    return record.date || getCafeBusinessDate(d);
  }
  return record.date || getCafeBusinessDate();
}

export function isRecordInBusinessDate(
  record: { id?: string; date?: string; createdAtMs?: number },
  businessDateStr: string
): boolean {
  return getEffectiveDatedRecordDate(record) === businessDateStr;
}

export type ReportTimeframe = 'Daily' | 'Weekly' | 'Monthly' | 'Custom';

export function formatShortDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function filterCompletedOrdersByTimeframe<T extends {
  id?: string;
  date?: string;
  createdAt?: string;
  createdAtMs?: number;
  status: string;
}>(
  orders: T[],
  options: {
    timeframe: ReportTimeframe;
    currentBusinessDate: string;
    dailyDate?: string;
    rangeStart?: string;
    rangeEnd?: string;
  }
): T[] {
  const { timeframe, currentBusinessDate } = options;
  const effectiveDailyDate = options.dailyDate || currentBusinessDate;
  const weekStartDate = shiftDateByDays(currentBusinessDate, -6);
  const currentMonthPrefix = currentBusinessDate.slice(0, 7);
  const rStart = options.rangeStart || currentBusinessDate;
  const rEnd = options.rangeEnd || currentBusinessDate;

  return orders.filter((o) => {
    if (o.status !== 'completed') return false;
    if (timeframe === 'Daily') {
      return isOrderInCafeShift(o, effectiveDailyDate);
    }
    if (!isOrderWithinCafeShiftHours(o)) return false;
    const shiftDate = getOrderShiftBusinessDate(o);
    if (timeframe === 'Weekly') {
      return shiftDate >= weekStartDate && shiftDate <= currentBusinessDate;
    }
    if (timeframe === 'Monthly') {
      return shiftDate.startsWith(currentMonthPrefix);
    }
    if (rStart === rEnd) {
      return isOrderInCafeShift(o, rStart);
    }
    return shiftDate >= rStart && shiftDate <= rEnd;
  });
}
