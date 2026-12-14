import mongoose from 'mongoose';

export async function connectDatabase(uri) {

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
}

export async function pingDatabase() {

  const { connection } = mongoose;
  if (connection.readyState !== 1) return false;
  await connection.db.command({ ping: 1 }, { timeoutMS: 2000 });
  return true;
}

export function disconnectDatabase() {
  
  return mongoose.disconnect();
}
