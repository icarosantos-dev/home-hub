import { Outlet } from 'react-router';
import { UndoToast } from '../../components/ui/UndoToast';
import { useAuth } from '../auth/AuthProvider';
import { useChoreActions } from './useChoreActions';

/** Holds the actions and their undo for one signed-in member, around whichever screen of Afazeres is open. */
function ChoresFrame({ memberId }: { memberId: string }) {
  const actions = useChoreActions(memberId);
  return (
    <>
      <Outlet context={actions} />
      <UndoToast offer={actions.undo.offer} onUndo={() => actions.undo.offer?.undo?.()} />
    </>
  );
}

/**
 * Parent route of the list and of "Feitos". The undo lives here so it survives going from one to the other: opening
 * the history is how a member checks that they marked the right chore (AF-04, AF-05).
 */
export function ChoresLayout() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return <ChoresFrame memberId={state.me.user.id} />;
}
