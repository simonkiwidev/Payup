import { toDecimalString, formatRate } from './money';
import { getCategory } from './categories';
import type { Expense, Group, Member } from './types';

function cell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function buildCsv(group: Group, members: Member[], expenses: Expense[]): string {
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? 'Unknown';
  const cur = group.currency;
  const header = [
    'Date', 'Type', 'Description', 'Category', 'Original amount', 'Original currency', 'Rate', `Amount (${cur})`, 'Paid by',
    ...members.map((m) => `${m.name} share (${cur})`), 'Notes',
  ];
  const rows = [header];
  const list = expenses.filter((e) => !e.deleted).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  for (const e of list) {
    const paidBy = e.payers.map((p) => (e.payers.length > 1 ? `${name(p.memberId)} (${toDecimalString(p.amount, cur)})` : name(p.memberId))).join('; ');
    const desc = e.kind === 'payment' ? `${name(e.payers[0]?.memberId)} paid ${name(e.splits[0]?.memberId)}` : e.description;
    rows.push([
      e.date,
      e.kind === 'payment' ? 'Payment' : 'Expense',
      desc,
      e.kind === 'payment' ? 'Payment' : getCategory(e.category).label,
      toDecimalString(e.amount, e.currency),
      e.currency,
      formatRate(e.fxRate),
      toDecimalString(e.groupAmount, cur),
      paidBy,
      ...members.map((m) => {
        const s = e.splits.filter((x) => x.memberId === m.id).reduce((a, x) => a + x.amount, 0);
        return s ? toDecimalString(s, cur) : '0';
      }),
      e.notes ?? '',
    ]);
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
