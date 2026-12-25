import { getDb, closeDb } from './database.js';
import { seedDatabase } from './seed.js';

const db = getDb();
const res = seedDatabase(db);
console.log('[SEED] Completed:', {
  adminCreated: res.adminCreated,
  adminEmail: res.adminEmail,
  passwordGenerated: Boolean(res.generatedAdminPassword),
});
if (res.generatedAdminPassword) {
  console.log(`[SEED] Generated initial owner password written to data/ADMIN_BOOTSTRAP.txt`);
}
closeDb();
