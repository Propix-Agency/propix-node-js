import 'dotenv/config';
import mongoose from 'mongoose';
import { importLebanonGeographicData } from './geographicDataImporter.js';

const dataDirectory = process.argv[2];

if (!dataDirectory) {
  console.error('Usage: node src/modules/dataImport/geographic/geographicDataImporter.cli.js <extracted-geographic-directory>');
  process.exitCode = 1;
} else {
  try {
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not defined in the environment.');
    await mongoose.connect(process.env.MONGODB_URI);
    const result = await importLebanonGeographicData({
      dataDirectory,
      onProgress: ({ stage, stats }) => {
        console.log(`[Geographic Import] ${stage}`, JSON.stringify(stats));
      },
    });
    console.log('\nGeographic import completed:', JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('\nGeographic import failed:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
