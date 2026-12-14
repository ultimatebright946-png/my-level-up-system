```js
export async function usePostgresAuthState(baileys) {
  if (!pool) {
    throw new Error(
      'PostgreSQL is required for database-backed WhatsApp authentication.'
    );
  }

  const { BufferJSON, initAuthCreds, proto } = baileys;

  const decode = value =>
    value == null
      ? value
      : JSON.parse(JSON.stringify(value), BufferJSON.reviver);

  const read = async key => {
    const { rows } = await pool.query(
      'SELECT value FROM architect_whatsapp_auth WHERE key=$1',
      [key]
    );

    return decode(rows[0]?.value);
  };

  // Initialize fresh credentials only when none exist.
  let creds = await read('creds');

  if (!creds || !creds.noiseKey || !creds.signedIdentityKey) {
    creds = initAuthCreds();

    await pool.query(
      `INSERT INTO architect_whatsapp_auth(key,value,updated_at)
       VALUES('creds',$1::jsonb,now())
       ON CONFLICT(key)
       DO UPDATE SET value=EXCLUDED.value,updated_at=now()`,
      [JSON.stringify(creds, BufferJSON.replacer)]
    );
  }

  const state = {
    creds,

    keys: {
      get: async (type, ids) => {
        const result = {};

        if (!ids.length) return result;

        const names = ids.map(id => `${type}-${id}`);

        const { rows } = await pool.query(
          'SELECT key,value FROM architect_whatsapp_auth WHERE key=ANY($1::text[])',
          [names]
        );

        for (const row of rows) {
          const id = row.key.slice(type.length + 1);
          let value = decode(row.value);

          if (type === 'app-state-sync-key' && value) {
            value = proto.Message.AppStateSyncKeyData.fromObject(value);
          }

          result[id] = value ?? null;
        }

        return result;
      },

      set: async data => {
        const client = await pool.connect();

        try {
          await client.query('BEGIN');

          for (const [type, entries] of Object.entries(data)) {
            for (const [id, value] of Object.entries(entries || {})) {
              const key = `${type}-${id}`;

              if (value == null) {
                await client.query(
                  'DELETE FROM architect_whatsapp_auth WHERE key=$1',
                  [key]
                );
              } else {
                await client.query(
                  `INSERT INTO architect_whatsapp_auth(key,value,updated_at)
                   VALUES($1,$2::jsonb,now())
                   ON CONFLICT(key)
                   DO UPDATE SET value=EXCLUDED.value,updated_at=now()`,
                  [key, JSON.stringify(value, BufferJSON.replacer)]
                );
              }
            }
          }

          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      }
    }
  };

  return {
    state,

    saveCreds: async () => {
      await pool.query(
        `INSERT INTO architect_whatsapp_auth(key,value,updated_at)
         VALUES('creds',$1::jsonb,now())
         ON CONFLICT(key)
         DO UPDATE SET value=EXCLUDED.value,updated_at=now()`,
        [JSON.stringify(creds, BufferJSON.replacer)]
      );
    }
  };
}
```
