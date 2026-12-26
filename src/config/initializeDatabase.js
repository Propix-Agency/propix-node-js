/*
initializeDatabase.js: مسؤول عن إنشاء فهارس النماذج.
*/

import mongoose from "mongoose";
import { performance } from "node:perf_hooks";

import registeredModels from "../modules/models/index.js";

const INDEX_INITIALIZATION_CONCURRENCY = 3;

const initializeDatabase = async () => {
  if (mongoose.connection.readyState !== 1) {
    throw new Error("Database must be connected before initializing indexes.");
  }

  console.info(
    `Initializing database indexes for ${registeredModels.length} models...`,
  );

  const initializedModels = [];
  const totalStartTime = performance.now();

  for (
    let i = 0;
    i < registeredModels.length;
    i += INDEX_INITIALIZATION_CONCURRENCY
  ) {
    const batch = registeredModels.slice(
      i,
      i + INDEX_INITIALIZATION_CONCURRENCY,
    );

    const results = await Promise.allSettled(
      batch.map(async (Model) => {
        const modelStartTime = performance.now();

        try {
          await Model.createIndexes();

          return {
            modelName: Model.modelName,
            duration: ((performance.now() - modelStartTime) / 1000).toFixed(2),
          };
        } catch (error) {
          throw new Error(
            `Failed to initialize indexes for model "${Model.modelName}".`,
            { cause: error },
          );
        }
      }),
    );

    for (let j = 0; j < results.length; j++) {
      const result = results[j];

      if (result.status === "rejected") {
        console.error(result.reason);
        throw result.reason;
      }

      initializedModels.push(result.value.modelName);

      console.info(
        `[Indexes] ${result.value.modelName}: ${result.value.duration}s`,
      );
    }
  }

  const totalDuration = ((performance.now() - totalStartTime) / 1000).toFixed(
    2,
  );

  console.info(
    `Database indexes initialized successfully for ${initializedModels.length} models in ${totalDuration}s.`,
  );

  return initializedModels;
};

export default initializeDatabase;
