require('dotenv').config();
const mongoose = require('mongoose');
const { loadConfig } = require('../src/config/env');
const { connectDatabase } = require('../src/config/database');
const { migrateLegacyMessages } = require('../src/config/migrate');

(async () => {
  await connectDatabase(loadConfig().databaseUrl);
  console.log(`Migrated ${await migrateLegacyMessages()} legacy message group(s).`);
  await mongoose.disconnect();
})().catch((error) => { console.error(error); process.exit(1); });
