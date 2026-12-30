import { useState } from 'react';
import { deleteGroup } from '../data/api';
import type { Group } from '../lib/types';
import { useOnline } from './OfflineBanner';
import { useToast } from './toast';
import { Confirm } from './ui';

/** "Are you sure?" then delete a group or a split bill, for everyone on it. */
export function DeleteSplit({ group, open, onClose, onConfirmed }: { group: Group; open: boolean; onClose: () => void; onConfirmed?: () => void }) {
  const toast = useToast();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const what = group.kind === 'bill' ? 'bill' : 'group';
  return (
    <Confirm
      open={open}
      onClose={onClose}
      danger
      title={`Delete this ${what}?`}
      confirmLabel="Delete"
      body={
        <>
          “{group.name}” {what === 'bill' ? 'and its ticks and payments' : 'and all its expenses'} will be deleted <b className="text-ink">for everyone</b>. This can't be undone.
          {!online && <p className="mt-2 font-semibold text-ink">Deleting needs a connection.</p>}
        </>
      }
      onConfirm={async () => {
        if (busy || !online) return;
        setBusy(true);
        onClose();
        onConfirmed?.();
        try {
          await deleteGroup(group.id);
          toast(what === 'bill' ? 'Bill deleted' : 'Group deleted');
        } catch (e) {
          console.error(e);
          toast(`Couldn't delete the ${what}. Check your connection and try again.`, undefined, 'error');
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
