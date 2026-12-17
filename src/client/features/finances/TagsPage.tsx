import { useState } from 'react';
import type { Tag } from '../../../shared/tags';
import { ArchivedList } from '../../components/ui/ArchivedList';
import { useFirstSyncDone } from '../../hooks/useFirstSyncDone';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import { MEMBER_COLOR_CLASSES } from '../settings/member-color-classes';
import { TagForm } from './components/TagForm';
import { useTags } from './hooks/useTags';
import { archiveTag, editTag, unarchiveTag } from './tags-data';

/** One tag of the list; a tap opens the edit form. */
function TagRow({ tag, onEdit }: { tag: Tag; onEdit: () => void }) {
  return (
    <li className="bg-surface shadow-card rounded-card">
      <button
        type="button"
        aria-label={ptBR.tags.editTag(tag.name)}
        className="flex min-h-16 w-full items-center gap-3 px-5 py-2 text-left"
        onClick={onEdit}
      >
        <span
          aria-hidden="true"
          className={`${MEMBER_COLOR_CLASSES[tag.color]} size-6 shrink-0 rounded-full`}
        />
        <span className="font-heading min-w-0 text-lg font-semibold break-words">{tag.name}</span>
      </button>
    </li>
  );
}

/** Etiquetas: rename, recolor, archive and reactivate the tags created while registering expenses (FIN-07). */
function TagsContent({ householdId }: { householdId: string }) {
  const copy = ptBR.tags;
  const stored = useTags();
  const synced = useFirstSyncDone();
  const [editing, setEditing] = useState<Tag | null>(null);
  if (stored === undefined) return null;
  const tags = stored
    .filter((tag) => (tag.deleted_at ?? null) === null)
    .sort((a, b) => a.name_key.localeCompare(b.name_key, 'pt-BR'));
  const active = tags.filter((tag) => tag.archived_at === null);

  /** Closes the form and runs the local write it asked for. */
  function closeAnd(write: (now: Date) => Promise<void>) {
    setEditing(null);
    void write(new Date());
  }

  return (
    <main className="flex flex-col gap-4">
      <h2 className="font-heading text-2xl font-semibold">{copy.title}</h2>
      {active.length === 0 && synced && <p className="text-muted">{copy.empty}</p>}
      <ul aria-label={copy.title} className="flex flex-col gap-3">
        {active.map((tag) => (
          <TagRow key={tag.id} tag={tag} onEdit={() => setEditing(tag)} />
        ))}
      </ul>
      <ArchivedList
        heading={copy.archived}
        items={tags.filter((tag) => tag.archived_at !== null)}
        buttonText={copy.reactivate}
        buttonLabel={copy.unarchive}
        onRestore={(tag) => void unarchiveTag(tag.id, new Date())}
      />
      {editing !== null && (
        <TagForm
          tag={editing}
          others={tags.filter((tag) => tag.id !== editing.id)}
          onSubmit={(draft) => closeAnd((now) => editTag(householdId, editing.id, draft, now))}
          onArchive={() => closeAnd((now) => archiveTag(editing.id, now))}
          onCancel={() => setEditing(null)}
        />
      )}
    </main>
  );
}

/** The Etiquetas route, shown only to a signed-in member. */
export function TagsPage() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return <TagsContent householdId={state.me.household.id} />;
}
