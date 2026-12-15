/**
 * Cafe operates on a configurable shift cycle (default: 6:00 PM to next day 6:00 AM,
 * with daily analytics resetting at 12:00 PM / right after 11:59 AM).
 *
 * Example (default 18:00 -> 06:00, reset 12:00):
 * - 14/12/2026 6:00 PM to 15/12/2026 6:00 AM -> sales belong to business date 2026-12-14.
 * - Viewing daily analytics from 14/12/2026 6:00 PM until 15/12/2026 11:59 AM
 *   shows the 14/12 6:00 PM – 15/12 6:00 AM shift data.
 * - At 15/12/2026 12:00 PM (right after 11:59 AM), business date becomes 2026-12-15
 *   and daily analytics reset.
 */

export interface CafeShiftConfig {
  startTime: string; // 24h "HH:MM", default "18:00"
  endTime: string;   // 24h "HH:MM", default "06:00"
  resetTime: string; // 24h "HH:MM", default "12:00"
}

export const DEFAULT_SHIFT_CONFIG: CafeShiftConfig = {
  startTime: '18:00',
  endTime: '06:00',
  resetTime: '12:00',
};

export function parseHHMM(timeStr?: string, fallback: string = '18:00'): { hour: number; minute: number; totalMinutes: number } {
  const source = timeStr && /^\d{1,2}:\d{2}$/.test(timeStr.trim()) ? timeStr.trim() : fallback;
  const [hRaw, mRaw] = source.split(':').map(Number);
  const hour = Number.isFinite(hRaw) ? Math.max(0, Math.min(23, hRaw)) : 0;
  const minute = Number.isFinite(mRaw) ? Math.max(0, Math.min(59, mRaw)) : 0;
  return { hour, minute, totalMinutes: hour * 60 + minute };
}

export function formatTime12h(timeStr?: string): string {
  const { hour, minute } = parseHHMM(timeStr, '18:00');
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${String(minute).padStart(2, '0')} ${period}`;
}

export function isOvernightShift(config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG): boolean {
  const start = parseHHMM(config.startTime, DEFAULT_SHIFT_CONFIG.startTime).totalMinutes;
  const end = parseHHMM(config.endTime, DEFAULT_SHIFT_CONFIG.endTime).totalMinutes;
  return start >= end;
}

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

export function getShiftEndDate(businessDateStr: string, config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG): string {
  return isOvernightShift(config) ? shiftDateByDays(businessDateStr, 1) : businessDateStr;
}

export function getCafeBusinessDate(
  d: Date = new Date(),
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): string {
  const target = new Date(d);
  const startMins = parseHHMM(config.startTime, DEFAULT_SHIFT_CONFIG.startTime).totalMinutes;
  const endMins = parseHHMM(config.endTime, DEFAULT_SHIFT_CONFIG.endTime).totalMinutes;
  const resetMins = parseHHMM(config.resetTime, DEFAULT_SHIFT_CONFIG.resetTime).totalMinutes;
  const nowMins = target.getHours() * 60 + target.getMinutes();

  if (startMins >= endMins) {
    // Overnight shift: reset happens between endTime and startTime
    const effectiveReset = Math.min(startMins, Math.max(endMins, resetMins));
    if (nowMins < effectiveReset) {
      target.setDate(target.getDate() - 1);
    }
  } else {
    // Same-day shift
    if (resetMins <= startMins) {
      if (nowMins < resetMins) {
        target.setDate(target.getDate() - 1);
      }
    } else if (resetMins >= endMins) {
      if (nowMins >= resetMins) {
        target.setDate(target.getDate() + 1);
      }
    }
  }

  return formatLocalDateStr(target);
}

export function getCafeYesterdayDate(
  d: Date = new Date(),
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): string {
  return shiftDateByDays(getCafeBusinessDate(d, config), -1);
}

/**
 * Returns YYMMDD prefix for order numbers based on cafe business date (e.g. 261214).
 */
export function getCafeOrderPrefix(
  d: Date = new Date(),
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): string {
  const dateStr = getCafeBusinessDate(d, config);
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
 * Computes the next 1-based sequential order number for the active configured cafe shift.
 * Automatically resets to 1 when the shift advances to a new business date,
 * and ignores legacy YYMMDD-prefixed order numbers (6+ digits).
 */
export function getNextShiftOrderNumber(
  existingOrders: Array<{
    id?: string;
    orderNumber?: string;
    date?: string;
    shiftDate?: string;
    status?: string;
    createdAt?: string;
    createdAtMs?: number;
  }>,
  now: Date = new Date(),
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG,
  localMaxForShift: number = 0
): { nextNumber: number; activeShiftDate: string } {
  const activeShiftDate = getCafeBusinessDate(now, config);
  const existingNs = existingOrders
    .filter((o) => {
      if (o.status === 'cancelled') return false;
      const cleanNum = (o.orderNumber || '').replace(/^#/, '').trim();
      if (!/^\d{1,5}$/.test(cleanNum)) return false;
      const orderShift = o.shiftDate || getOrderShiftBusinessDate(o, config);
      return orderShift === activeShiftDate;
    })
    .map((o) => parseInt((o.orderNumber || '').replace(/^#/, '').trim(), 10))
    .filter((n) => !isNaN(n) && n > 0);

  const firestoreMax = existingNs.length > 0 ? Math.max(...existingNs) : 0;
  return {
    nextNumber: Math.max(firestoreMax, localMaxForShift) + 1,
    activeShiftDate,
  };
}

/**
 * Returns [startMs, endMs] for a business date's configured shift.
 */
export function getCafeShiftBounds(
  businessDateStr: string,
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): { startMs: number; endMs: number } {
  const [y, m, day] = businessDateStr.split('-').map(Number);
  const start = parseHHMM(config.startTime, DEFAULT_SHIFT_CONFIG.startTime);
  const end = parseHHMM(config.endTime, DEFAULT_SHIFT_CONFIG.endTime);
  const endDayOffset = start.totalMinutes >= end.totalMinutes ? 1 : 0;

  const startMs = new Date(y, m - 1, day, start.hour, start.minute, 0, 0).getTime();
  const endMs = new Date(y, m - 1, day + endDayOffset, end.hour, end.minute, 59, 999).getTime();
  return { startMs, endMs };
}

/**
 * Computes [startMs, endMs] and effective shift end date for a user-selected From -> To date range.
 * For overnight shifts:
 * - Single date (14/12 to 14/12) covers 14/12 shiftStart -> 15/12 shiftEnd.
 * - Cross-day range (14/12 to 15/12) covers 14/12 shiftStart -> 15/12 shiftEnd.
 */
export function getShiftRangeBounds(
  fromDate?: string,
  toDate?: string,
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): {
  startMs: number | null;
  endMs: number | null;
  effectiveEndDate: string | null;
  shiftEndBusinessDate: string | null;
} {
  const cleanFrom = fromDate?.trim() || '';
  const cleanTo = toDate?.trim() || '';
  if (!cleanFrom && !cleanTo) {
    return { startMs: null, endMs: null, effectiveEndDate: null, shiftEndBusinessDate: null };
  }

  let rStart = cleanFrom;
  let rEnd = cleanTo;
  if (rStart && rEnd && rStart > rEnd) {
    [rStart, rEnd] = [rEnd, rStart];
  }

  const start = parseHHMM(config.startTime, DEFAULT_SHIFT_CONFIG.startTime);
  const end = parseHHMM(config.endTime, DEFAULT_SHIFT_CONFIG.endTime);
  const overnight = start.totalMinutes >= end.totalMinutes;

  let startMs: number | null = null;
  if (rStart) {
    const [y, m, d] = rStart.split('-').map(Number);
    startMs = new Date(y, m - 1, d, start.hour, start.minute, 0, 0).getTime();
  }

  let endMs: number | null = null;
  let effectiveEndDate: string | null = null;
  let shiftEndBusinessDate: string | null = null;
  if (rEnd) {
    const endDayOffset = overnight && rStart === rEnd ? 1 : 0;
    effectiveEndDate = endDayOffset === 1 ? shiftDateByDays(rEnd, 1) : rEnd;
    shiftEndBusinessDate = overnight ? shiftDateByDays(effectiveEndDate, -1) : effectiveEndDate;
    const [y, m, d] = effectiveEndDate.split('-').map(Number);
    endMs = new Date(y, m - 1, d, end.hour, end.minute, 59, 999).getTime();
  }

  return { startMs, endMs, effectiveEndDate, shiftEndBusinessDate };
}

export function isOrderInShiftDateRange(
  order: { id?: string; date?: string; shiftDate?: string; createdAt?: string; createdAtMs?: number },
  fromDate?: string,
  toDate?: string,
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): boolean {
  const { startMs, endMs, shiftEndBusinessDate } = getShiftRangeBounds(fromDate, toDate, config);
  if (startMs === null && endMs === null) return true;

  const ts = order.createdAtMs ?? extractRecordTimestampMs(order.id, order.createdAt);
  if (ts !== null) {
    if (startMs !== null && ts < startMs) return false;
    if (endMs !== null && ts > endMs) return false;
    return true;
  }

  const cleanFrom = fromDate?.trim() || '';
  const cleanTo = toDate?.trim() || '';
  const rStart = cleanFrom && cleanTo && cleanFrom > cleanTo ? cleanTo : cleanFrom;
  const orderShift = order.shiftDate || getOrderShiftBusinessDate(order, config);
  if (rStart && orderShift < rStart) return false;
  if (shiftEndBusinessDate && orderShift > shiftEndBusinessDate) return false;
  return true;
}

/**
 * Generates ordered hour numbers (0-23) covered by the configured shift for Sales Velocity chart.
 */
export function getShiftChartHours(config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG): number[] {
  const startHour = parseHHMM(config.startTime, DEFAULT_SHIFT_CONFIG.startTime).hour;
  const endHour = parseHHMM(config.endTime, DEFAULT_SHIFT_CONFIG.endTime).hour;
  const hours: number[] = [];

  if (startHour === endHour) {
    for (let i = 0; i < 24; i++) hours.push((startHour + i) % 24);
    return hours;
  }

  let h = startHour;
  while (true) {
    hours.push(h);
    if (h === endHour) break;
    h = (h + 1) % 24;
    if (hours.length >= 24) break;
  }
  return hours;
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

export function isTimeWithinCafeHours(
  hour: number,
  minute: number = 0,
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): boolean {
  const mins = hour * 60 + minute;
  const startMins = parseHHMM(config.startTime, DEFAULT_SHIFT_CONFIG.startTime).totalMinutes;
  const endMins = parseHHMM(config.endTime, DEFAULT_SHIFT_CONFIG.endTime).totalMinutes;

  if (startMins >= endMins) {
    return mins >= startMins || mins <= endMins;
  }
  return mins >= startMins && mins <= endMins;
}

/**
 * Checks whether an order belongs strictly to the given businessDate's configured shift.
 */
export function isOrderInCafeShift(
  order: { id?: string; date?: string; createdAt?: string; createdAtMs?: number },
  businessDateStr: string,
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): boolean {
  const ts = order.createdAtMs ?? extractRecordTimestampMs(order.id, order.createdAt);
  if (ts !== null) {
    const { startMs, endMs } = getCafeShiftBounds(businessDateStr, config);
    return ts >= startMs && ts <= endMs;
  }

  if (order.date !== businessDateStr) return false;
  const hm = parseTimeHourMinute(order.createdAt);
  if (!hm) return true;
  return isTimeWithinCafeHours(hm.hour, hm.minute, config);
}

/**
 * Checks whether an order falls within the configured cafe operating hours.
 */
export function isOrderWithinCafeShiftHours(
  order: {
    id?: string;
    createdAt?: string;
    createdAtMs?: number;
  },
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): boolean {
  const ts = order.createdAtMs ?? extractRecordTimestampMs(order.id, order.createdAt);
  if (ts !== null) {
    const d = new Date(ts);
    return isTimeWithinCafeHours(d.getHours(), d.getMinutes(), config);
  }
  const hm = parseTimeHourMinute(order.createdAt);
  if (!hm) return true;
  return isTimeWithinCafeHours(hm.hour, hm.minute, config);
}

/**
 * Resolves the cafe business date (YYYY-MM-DD) for an order under the configured shift & reset cycle.
 */
export function getOrderShiftBusinessDate(
  order: {
    id?: string;
    date?: string;
    createdAt?: string;
    createdAtMs?: number;
  },
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): string {
  const ts = order.createdAtMs ?? extractRecordTimestampMs(order.id, order.createdAt);
  if (ts !== null) {
    return getCafeBusinessDate(new Date(ts), config);
  }
  return order.date || getCafeBusinessDate(new Date(), config);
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
export function getEffectiveDatedRecordDate(
  record: {
    id?: string;
    date?: string;
    createdAtMs?: number;
  },
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): string {
  if (record.createdAtMs !== undefined) {
    return record.date || getCafeBusinessDate(new Date(record.createdAtMs), config);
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
    return record.date || getCafeBusinessDate(d, config);
  }
  return record.date || getCafeBusinessDate(new Date(), config);
}

export function isRecordInBusinessDate(
  record: { id?: string; date?: string; createdAtMs?: number },
  businessDateStr: string,
  config: CafeShiftConfig = DEFAULT_SHIFT_CONFIG
): boolean {
  return getEffectiveDatedRecordDate(record, config) === businessDateStr;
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
    shiftConfig?: CafeShiftConfig;
  }
): T[] {
  const { timeframe, currentBusinessDate } = options;
  const shiftConfig = options.shiftConfig || DEFAULT_SHIFT_CONFIG;
  const effectiveDailyDate = options.dailyDate || currentBusinessDate;
  const weekStartDate = shiftDateByDays(currentBusinessDate, -6);
  const currentMonthPrefix = currentBusinessDate.slice(0, 7);
  const rStart = options.rangeStart || currentBusinessDate;
  const rEnd = options.rangeEnd || currentBusinessDate;

  return orders.filter((o) => {
    if (o.status !== 'completed') return false;
    if (timeframe === 'Daily') {
      return isOrderInCafeShift(o, effectiveDailyDate, shiftConfig);
    }
    if (!isOrderWithinCafeShiftHours(o, shiftConfig)) return false;
    const shiftDate = getOrderShiftBusinessDate(o, shiftConfig);
    if (timeframe === 'Weekly') {
      return shiftDate >= weekStartDate && shiftDate <= currentBusinessDate;
    }
    if (timeframe === 'Monthly') {
      return shiftDate.startsWith(currentMonthPrefix);
    }
    return isOrderInShiftDateRange(o, rStart, rEnd, shiftConfig);
  });
}
