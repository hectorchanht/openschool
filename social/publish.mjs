#!/usr/bin/env node
// Publish gate. node social/publish.mjs <queue/DATE.json>
// For each draft, asks canPublish(): only a draft Hector approved (status "approved",
// approval.by "hector", approval.at set), carrying its source + report path, on a channel
// with a wired adapter and credentials, may go out. Everything else is refused with a reason
// and nothing is sent. Today no adapter is wired, so this never publishes.
import { readFileSync } from 'node:fs';
import { canPublish, ADAPTERS } from './lib.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node social/publish.mjs <queue/DATE.json>'); process.exit(2); }
const { drafts } = JSON.parse(readFileSync(file, 'utf8'));
let sent = 0;
for (const draft of drafts) {
  const gate = canPublish(draft, process.env);
  if (!gate.ok) { console.log(`HOLD  ${draft.id}: ${gate.reason}`); continue; }
  await ADAPTERS[draft.platform](draft, process.env);
  console.log(`SENT  ${draft.id}`); sent++;
}
console.log(`${sent} published, ${drafts.length - sent} held`);
