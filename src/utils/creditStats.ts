/**
 * 鸡腿流水：GET /api/account/credit/page-N 返回
 *   { success, data: [[变化, 余额, 原因, 时间], ...] }，每页 20 条，按时间倒序。
 * 签到收入的原因以「签到收益」开头。日期按北京时间（Asia/Shanghai，UTC+8，无夏令时）分组。
 */

export const CREDIT_PAGE_SIZE = 20;
export const CREDIT_MAX_PAGE = 100;

export interface CreditRow {
  diff: number;
  balance: number;
  reason: string;
  createdAt: string;
  /** 毫秒时间戳；解析失败为 0 */
  time: number;
}

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

function num(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return 0;
}

export function parseCreditRows(raw: unknown): CreditRow[] {
  if (!raw || typeof raw !== 'object') return [];
  const data = (raw as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  const rows: CreditRow[] = [];
  for (const entry of data) {
    if (Array.isArray(entry)) {
      const createdAt = typeof entry[3] === 'string' ? entry[3] : '';
      rows.push({
        diff: num(entry[0]),
        balance: num(entry[1]),
        reason: typeof entry[2] === 'string' ? entry[2] : '',
        createdAt,
        time: Date.parse(createdAt) || 0,
      });
    } else if (entry && typeof entry === 'object') {
      const item = entry as Record<string, unknown>;
      const createdAt = String(item.created_at ?? item.createdAt ?? '');
      rows.push({
        diff: num(item.diff ?? item.change),
        balance: num(item.balance),
        reason: String(item.reason ?? item.remark ?? ''),
        createdAt,
        time: Date.parse(createdAt) || 0,
      });
    }
  }
  return rows;
}

export function isCheckinRow(row: Pick<CreditRow, 'reason'>): boolean {
  return row.reason.trim().startsWith('签到收益');
}

/** 北京时间的 { year, month(1-12), day } */
export function shanghaiDateParts(time: number): { year: number; month: number; day: number } {
  const d = new Date(time + SHANGHAI_OFFSET_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function shanghaiDateKey(time: number): string {
  const { year, month, day } = shanghaiDateParts(time);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 某个北京时间月份开始的毫秒时间戳 */
export function shanghaiMonthStart(year: number, month: number): number {
  return Date.UTC(year, month - 1, 1) - SHANGHAI_OFFSET_MS;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export interface StatPoint {
  x: string;
  y: number;
}

export interface CheckinSummary {
  total: number;
  /** 有签到记录的天数 */
  days: number;
  average: number;
  best: number;
}

function summarize(values: number[], days: number): CheckinSummary {
  const total = values.reduce((sum, v) => sum + v, 0);
  return {
    total,
    days,
    average: days > 0 ? Math.round((total / days) * 10) / 10 : 0,
    best: values.length > 0 ? Math.max(...values) : 0,
  };
}

/** 月视图：当月每天的签到收益 */
export function aggregateCheckinByDay(
  rows: readonly CreditRow[],
  year: number,
  month: number,
): { points: StatPoint[]; summary: CheckinSummary } {
  const totals = new Array<number>(daysInMonth(year, month)).fill(0);
  const seenDays = new Set<number>();
  for (const row of rows) {
    if (!row.time || !isCheckinRow(row)) continue;
    const parts = shanghaiDateParts(row.time);
    if (parts.year !== year || parts.month !== month) continue;
    totals[parts.day - 1] += row.diff;
    seenDays.add(parts.day);
  }
  return {
    points: totals.map((y, i) => ({ x: String(i + 1), y })),
    summary: summarize(
      totals.filter((_, i) => seenDays.has(i + 1)),
      seenDays.size,
    ),
  };
}

/** 年视图：每个月的签到收益合计 */
export function aggregateCheckinByMonth(
  rows: readonly CreditRow[],
  year: number,
): { points: StatPoint[]; summary: CheckinSummary } {
  const totals = new Array<number>(12).fill(0);
  const days = new Set<string>();
  const dayValues = new Map<string, number>();
  for (const row of rows) {
    if (!row.time || !isCheckinRow(row)) continue;
    const parts = shanghaiDateParts(row.time);
    if (parts.year !== year) continue;
    totals[parts.month - 1] += row.diff;
    const key = shanghaiDateKey(row.time);
    days.add(key);
    dayValues.set(key, (dayValues.get(key) ?? 0) + row.diff);
  }
  return {
    points: totals.map((y, i) => ({ x: `${i + 1}月`, y })),
    summary: summarize([...dayValues.values()], days.size),
  };
}

/** 已加载的流水是否覆盖到了某个时间点（最旧一条早于它，或已经没有更多） */
export function creditRowsCover(
  rows: readonly CreditRow[],
  since: number,
  hasMore: boolean,
): boolean {
  if (!hasMore) return true;
  const oldest = rows.reduce((min, row) => (row.time && row.time < min ? row.time : min), Infinity);
  return oldest < since;
}
