import { validationResult } from "express-validator";
import { afterEach, describe, expect, it, vi } from "vitest";

import { validateRequest } from "./validateRequest.js";

vi.mock("express-validator", () => ({
  validationResult: vi.fn(),
}));

function createRequest() {
  return {};
}

function createResponse() {
  const res = {
    status: vi.fn(),
    json: vi.fn(),
  };

  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);

  return res;
}

describe("validateRequest Middleware", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("calls next when validation succeeds", () => {
    validationResult.mockReturnValue({
      isEmpty: () => true,
    });

    const req = createRequest();
    const res = createResponse();
    const next = vi.fn();

    validateRequest(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it("returns HTTP 422 when validation fails", () => {
    validationResult.mockReturnValue({
      isEmpty: () => false,
      array: () => [
        {
          path: "email",
          msg: "Invalid email address.",
          location: "body",
        },
      ],
    });

    const req = createRequest();
    const res = createResponse();
    const next = vi.fn();

    validateRequest(req, res, next);

    expect(res.status).toHaveBeenCalledWith(422);
    expect(next).not.toHaveBeenCalled();
  });

  it("returns the standardized error response", () => {
    validationResult.mockReturnValue({
      isEmpty: () => false,
      array: () => [
        {
          path: "email",
          msg: "Invalid email address.",
          location: "body",
        },
      ],
    });

    const req = createRequest();
    const res = createResponse();

    validateRequest(req, res, vi.fn());

    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: [
          {
            field: "email",
            message: "Invalid email address.",
            location: "body",
          },
        ],
      },
    });
  });

  it("maps multiple validation errors independently", () => {
    validationResult.mockReturnValue({
      isEmpty: () => false,
      array: () => [
        {
          path: "email",
          msg: "Invalid email address.",
          location: "body",
        },
        {
          path: "age",
          msg: "Age must be a positive number.",
          location: "query",
        },
        {
          path: "propertyId",
          msg: "Invalid property identifier.",
          location: "params",
        },
      ],
    });

    const req = createRequest();
    const res = createResponse();

    validateRequest(req, res, vi.fn());

    const response = res.json.mock.calls[0][0];

    expect(response.error.details).toEqual([
      {
        field: "email",
        message: "Invalid email address.",
        location: "body",
      },
      {
        field: "age",
        message: "Age must be a positive number.",
        location: "query",
      },
      {
        field: "propertyId",
        message: "Invalid property identifier.",
        location: "params",
      },
    ]);
  });

  it("does not return the old errors response property", () => {
    validationResult.mockReturnValue({
      isEmpty: () => false,
      array: () => [
        {
          path: "name",
          msg: "Name is required.",
          location: "body",
        },
      ],
    });

    const req = createRequest();
    const res = createResponse();

    validateRequest(req, res, vi.fn());

    const response = res.json.mock.calls[0][0];

    expect(response).toHaveProperty("error");
    expect(response).not.toHaveProperty("errors");
  });

  it("does not send a response when validation succeeds", () => {
    validationResult.mockReturnValue({
      isEmpty: () => true,
    });

    const res = createResponse();

    validateRequest(createRequest(), res, vi.fn());

    expect(res.json).not.toHaveBeenCalled();
  });
});
