const mongoose = require('mongoose');

async function connectDatabase(url) {
  await mongoose.connect(url);
  // Wait for unique indexes: duplicate prevention depends on them.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  return mongoose.connection;
}

module.exports = { connectDatabase };
