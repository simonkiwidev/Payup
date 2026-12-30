import { addMember, assignItem, splitIntoLines } from '../data/api';
import type { TypedClaims } from '../lib/itemised';
import { parseMoney, toDecimalString } from '../lib/money';
import type { BillItem, Expense, Group, ItemMode, Member } from '../lib/types';
import { useState } from 'react';
import { SplitSheet } from './SplitSheet';

/** The id of the person with this name, adding them if they're new. */
export function findOrAdd(groupId: string, members: Member[], name: string, me: string | null): string {
  const there = members.find((m) => m.active && m.name.trim().toLowerCase() === name.trim().toLowerCase());
  return there?.id ?? addMember(groupId, name, members.length, me);
}

/** Anyone on a saved bill can say who had an item, including someone who isn't on it yet. */
export function AssignSheet({ group, members, bill, item, me, onClose }: { group: Group; members: Member[]; bill: Expense; item: BillItem; me: string; onClose: () => void }) {
  const cur = bill.currency;
  // only what was changed here is saved, so ticks made while this is open survive
  const [opened] = useState(item);
  const save = (mode: ItemMode, claims: TypedClaims) => {
    const out: Record<string, number> = {};
    for (const [id, v] of Object.entries(claims)) {
      const n = mode === 'exact' ? (parseMoney(v || '0', cur) ?? 0) : Number((v || '0').replace(',', '.'));
      if (n > 0) out[id] = n;
    }
    assignItem(group, members, bill, opened, mode, out, me);
  };
  return (
    <SplitSheet
      title={`Who had ${item.name}?`}
      name={item.name}
      amount={item.amount}
      currency={cur}
      mode={opened.mode}
      claims={Object.fromEntries(Object.entries(opened.claims ?? {}).map(([id, v]) => [id, opened.mode === 'exact' ? toDecimalString(v, cur) : String(v)]))}
      people={members.filter((m) => m.active || m.id in (opened.claims ?? {}))}
      me={me}
      onAdd={(n) => findOrAdd(group.id, members, n, me)}
      onSave={save}
      onLines={(n) => splitIntoLines(group, members, bill, item.id, n, me)}
      onClose={onClose}
    />
  );
}
