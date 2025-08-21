const mongoose = require('mongoose');
(async () => {
  try {
    const uri = process.env.MONGODB_URI;
    console.log('MONGODB_URI=', uri);
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    console.log('mongoose connected OK');
    const s = await mongoose.connection.db.command({ connectionStatus: 1 });
    console.log(JSON.stringify(s, null, 2));
    await mongoose.disconnect();
    process.exit(0);
  } catch (e) {
    console.error('ERROR', e && e.message ? e.message : e);
    process.exit(2);
  }
})();
