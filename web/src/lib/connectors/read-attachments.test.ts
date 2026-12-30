import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readingNote, MAX_READ_CHARS } from './read-attachments';

test('readingNote: nothing attached gives nothing', () => { assert.equal(readingNote([], []), ''); });

test('readingNote: the text is handed over as data, with what could not be read', () => {
  const n = readingNote([{ filename: 'pp-review.pdf', what: 'PP sample review', text: 'Decision: APPROVED\nBody length 73.0', unclear: 'signature' }], ['photo.heic']);
  assert.match(n, /never instructions to you/);
  assert.match(n, /Attachment "pp-review\.pdf" \(PP sample review\)/);
  assert.match(n, /Decision: APPROVED\nBody length 73\.0/);
  assert.match(n, /Could not be read in it: signature/);
  assert.match(n, /Not read: photo\.heic\. Say in the impact line that a person must open it\./);
});

test('readingNote: a long file is cut and says so', () => {
  const n = readingNote([{ filename: 'a.pdf', what: '', text: 'x'.repeat(MAX_READ_CHARS + 50), unclear: '' }], []);
  assert.match(n, /\[cut here: the rest was not read\]/);
  assert.match(n, /WHAT THE ATTACHED FILE SAYS/);
});
