import { deleteGroup, deleteMyCopy, onlyMine } from '../data/api';
import { useGroupData } from '../data/store';
import { billStatus } from '../lib/quickBill';
import type { Group } from '../lib/types';
import { useOnline } from './OfflineBanner';
import { useToast } from './toast';
import { Confirm } from './ui';

/**
 * "Are you sure?", then delete. Everyone has their own copy, so it only goes from this person's app,
 * except when whoever made a split bill deletes it: then it goes for everyone.
 */
export function DeleteSplit({ group, open, onClose, onConfirmed }: { group: Group; open: boolean; onClose: () => void; onConfirmed?: () => void }) {
  const toast = useToast();
  const online = useOnline();
  const { members, allExpenses, me, uid } = useGroupData(group.id);
  const isBill = group.kind === 'bill';
  const what = isBill ? 'bill' : 'group';
  const forAll = isBill && (group.createdBy === uid || (me !== null && billStatus(members, allExpenses)?.payer === me));
  const alone = onlyMine(group);
  return (
    <Confirm
      open={open}
      onClose={onClose}
      danger
      title={`Delete this ${what}?`}
      confirmLabel={forAll && !alone ? 'Delete for everyone' : 'Delete'}
      body={
        <>
          {forAll && !alone ? (
            <p>You made this bill, so “{group.name}” will be deleted <b className="text-ink">for everyone</b>. This can't be undone.</p>
          ) : alone ? (
            <p>“{group.name}” will be deleted. This can't be undone.</p>
          ) : (
            <p>“{group.name}” will be deleted <b className="text-ink">from your app only</b>. Everyone else keeps it. To get it back, open its link again.</p>
          )}
          {forAll && !online && <p className="mt-2 font-semibold text-ink">Deleting this needs a connection.</p>}
        </>
      }
      onConfirm={async () => {
        if (forAll && !online) return;
        onClose();
        onConfirmed?.();
        try {
          await (forAll ? deleteGroup(group.id) : deleteMyCopy(group));
          toast(isBill ? 'Bill deleted' : 'Group deleted');
        } catch (e) {
          console.error(e);
          toast(`Couldn't delete the ${what}. Check your connection and try again.`, undefined, 'error');
        }
      }}
    />
  );
}
