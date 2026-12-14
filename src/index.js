```js
import { db } from './game.js';
import { start, state } from './bot.js';
import { serve } from './web.js';
import {
  initialiseDatabase,
  persistDatabase,
  pool,
  recordPermissionEvent
} from './storage.js';
import { setSink } from './authority.js';

console.log('[startup] Initialising database...');

await initialiseDatabase(db);

db.config ||= {};
db.authority ||= { log: [] };

setSink(recordPermissionEvent);

let saving = false;
let shuttingDown = false;
let retryTimer = null;
let reconnectScheduled = false;

async function save() {
  if (saving) return;

  saving = true;

  try {
    await persistDatabase(db);
  } finally {
    saving = false;
  }
}

const timer = setInterval(() => {
  save().catch(error =>
    console.error('[storage] Save failed:', error.message)
  );
}, 5000);

timer.unref?.();

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    if (shuttingDown) return;

    shuttingDown = true;
    clearInterval(timer);
    clearTimeout(retryTimer);

    try {
      await save();
      await pool?.end();
    } catch (error) {
      console.error('[shutdown] Error:', error.message);
    } finally {
      process.exit(0);
    }
  });
}

// Keep the website available independently of WhatsApp.
serve();

function scheduleRetry() {
  if (shuttingDown || reconnectScheduled) return;

  reconnectScheduled = true;

  retryTimer = setTimeout(async () => {
    reconnectScheduled = false;
    await bootWhatsApp();
  }, 15000);

  retryTimer.unref?.();
}

async function bootWhatsApp() {
  if (shuttingDown) return;

  try {
    console.log('[whatsapp] Starting WhatsApp client...');

    await start();

    console.log(
      '[whatsapp] Socket created; waiting for WhatsApp connection events.'
    );
  } catch (error) {
    state.status = 'startup_error';
    state.stage = 'startup_error';
    state.error = error?.message || String(error);

    console.error('[whatsapp] Startup failed:', state.error);

    scheduleRetry();
  }
}

void bootWhatsApp();
```
