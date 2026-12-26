
import { describe, expect, it } from "vitest";

import {
  DEFAULT_LANGUAGE,
  FALLBACK_LANGUAGE,
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGES_COUNT,
  isSupportedLanguage,
} from "./localization.constants.js";

describe("Localization Constants", () => {
  it("should support exactly 19 languages", () => {
    expect(SUPPORTED_LANGUAGES_COUNT).toBe(19);
    expect(SUPPORTED_LANGUAGES).toHaveLength(19);
  });

  it("should contain unique language codes", () => {
    expect(new Set(SUPPORTED_LANGUAGES).size).toBe(19);
  });

  it("should include all supported languages", () => {
    expect(SUPPORTED_LANGUAGES).toEqual(
      expect.arrayContaining([
        "en",
        "fr",
        "ar",
        "bn",
        "hi",
        "am",
        "si",
        "fil",
        "zh-CN",
        "zh-TW",
        "ja",
        "ko",
        "hy",
        "tr",
        "ru",
        "fa",
        "de",
        "it",
        "es",
      ]),
    );
  });

  it("should use English as the default language", () => {
    expect(DEFAULT_LANGUAGE).toBe("en");
  });

  it("should use English as the fallback language", () => {
    expect(FALLBACK_LANGUAGE).toBe("en");
  });

  describe("isSupportedLanguage", () => {
    it.each(SUPPORTED_LANGUAGES)(
      "should accept %s",
      (language) => {
        expect(isSupportedLanguage(language)).toBe(true);
      },
    );

    it.each([
      "unknown",
      "EN",
      "zh",
      "zh-HK",
      "ta",
      "",
      null,
      undefined,
      123,
      {},
    ])("should reject unsupported language: %s", (language) => {
      expect(isSupportedLanguage(language)).toBe(false);
    });
  });
});
