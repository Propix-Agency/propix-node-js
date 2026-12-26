
import { describe, it, expect } from "vitest";
import * as social from "./index.js";

describe("Social Services Index", () => {
  const expectedExports = [
    // Social Helpers
    "SOCIAL_TARGET_MODELS",
    "normalizeObjectId",
    "getSocialTargetModel",
    "assertDifferentUsers",
    "findActiveUserOrThrow",
    "findSocialTargetOrThrow",
    "findBlockBetweenUsers",
    "assertNoBlockBetweenUsers",

    // Block
    "blockUser",
    "unblockUser",
    "getBlockedUsers",
    "isBlocked",

    // Follow
    "followUser",
    "unfollowUser",
    "getFollowers",
    "getFollowing",
    "isFollowing",

    // Favorite
    "addFavorite",
    "removeFavorite",
    "getFavorites",
    "isFavorite",

    // Like
    "addLike",
    "removeLike",
    "getLikes",
    "isLiked",

    // Comment
    "createComment",
    "updateComment",
    "deleteComment",
    "getComments",
    "getCommentReplies",

    // Share
    "createShare",
    "getShares",
    "getShareCount",

    // Report
    "createReport",
    "cancelReport",
    "assignReport",
    "updateReportStatus",
    "getReportById",
    "getMyReports",
    "getReports",

    // Review
    "createReview",
    "updateReview",
    "deleteReview",
    "updateReviewStatus",
    "getReviewById",
    "getMyReviews",
    "getReviews",
    "getTargetReviews",

    // Conversation
    "createConversation",
    "getConversationById",
    "getMyConversations",
    "updateConversation",
    "addParticipants",
    "removeParticipant",
    "updateParticipantSettings",
    "closeConversation",
    "reopenConversation",

    // Message
    "sendMessage",
    "getMessageById",
    "getConversationMessages",
    "editMessage",
    "deleteMessage",
    "markMessageAsRead",
    "markConversationAsRead",
  ];

  it("should export all expected social functions", () => {
    for (const exportName of expectedExports) {
      expect(
        Object.hasOwn(social, exportName),
        `Missing export: ${exportName}`,
      ).toBe(true);
    }
  });

  it("should export all social functions as functions", () => {
    for (const exportName of expectedExports) {
      if (exportName === "SOCIAL_TARGET_MODELS") continue;

      expect(
        typeof social[exportName],
        `Invalid export: ${exportName}`,
      ).toBe("function");
    }
  });

  it("should expose all six social target models", () => {
    expect(Object.keys(social.SOCIAL_TARGET_MODELS).sort()).toEqual([
      "Comment",
      "Post",
      "Property",
      "Review",
      "Service",
      "User",
    ]);
  });
});
