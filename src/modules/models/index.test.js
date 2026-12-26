import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import registeredModels from "./index.js";

describe("Model Registry", () => {
  it("registers Address and Tax models", () => {
    const modelNames = registeredModels.map(
      (Model) => Model.modelName,
    );

    expect(modelNames).toContain("Address");
    expect(modelNames).toContain("Tax");
  });

  it("contains only valid Mongoose models", () => {
    for (const Model of registeredModels) {
      expect(Model).toBeTypeOf("function");
      expect(Model.prototype).toBeInstanceOf(mongoose.Model);
      expect(Model.modelName).toBeTypeOf("string");
    }
  });

  it("does not contain duplicate model names", () => {
    const modelNames = registeredModels.map(
      (Model) => Model.modelName,
    );

    expect(new Set(modelNames).size).toBe(modelNames.length);
  });

  it("does not register reusable location schema as a model", () => {
    const modelNames = registeredModels.map(
      (Model) => Model.modelName,
    );

    expect(modelNames).not.toContain("Location");
  });

  it("exposes an immutable registry", () => {
    expect(Object.isFrozen(registeredModels)).toBe(true);
  });
});
