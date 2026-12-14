'use client';
// Delete an update that should never be circulated. Asks once before the form submits; the action itself
// refuses a published update, which has to be withdrawn first.
import { SubmitButton } from '@/components/submit-button';

export function DeleteUpdateButton() {
  return (
    <SubmitButton className="btn sm red" onClick={(e) => { if (!window.confirm('Delete this update for good? It cannot be restored.')) e.preventDefault(); }}>Delete</SubmitButton>
  );
}
