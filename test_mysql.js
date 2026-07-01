const mysql = require('mysql2/promise');

async function test() {
  const methods = [
    { host: 'localhost', user: 'root', password: '' },
    { host: '127.0.0.1', user: 'root', password: '' },
    { host: '::1', user: 'root', password: '' },
    { socketPath: 'MySQL', user: 'root', password: '' },
    { host: 'localhost', user: 'root', password: '', authPlugins: { caching_sha2_password: true } },
    { host: 'localhost', user: 'root', password: '', defaultAuthPlugin: 'mysql_native_password' },
  ];
  
  for (const opts of methods) {
    try {
      const conn = await mysql.createConnection({ ...opts, connectTimeout: 3000 });
      console.log('✅ CONNECTED with:', JSON.stringify(opts));
      const [rows] = await conn.execute('SELECT VERSION() as v');
      console.log('Version:', rows[0].v);
      await conn.end();
      return opts;
    } catch(e) {
      console.log('❌ Failed:', opts.host || opts.socketPath, '-', e.code || e.message.substring(0, 60));
    }
  }
  console.log('\nAll methods failed. Trying password list with localhost...');
  
  const passwords = ['', 'root', 'admin', 'password', 'mysql', '888', '123456', 'Password1', 'root123', 'test', 'pass', 'p@ssw0rd', 'admin123'];
  for (const pw of passwords) {
    try {
      const conn = await mysql.createConnection({
        host: 'localhost', user: 'root', password: pw,
        connectTimeout: 2000,
      });
      console.log('✅ Connected with password:', pw);
      const [rows] = await conn.execute('SELECT user, host, plugin FROM mysql.user');
      console.log('Users:', rows.map(r => r.user + '@' + r.host + ' (' + r.plugin + ')').join(', '));
      await conn.end();
      return;
    } catch(e) {
      // skip
    }
  }
  console.log('❌ All passwords exhausted');
}

test().catch(console.error);
