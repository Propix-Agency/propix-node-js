import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import dns from "node:dns";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Portfolio from "../../../models/business/portfolio/portfolio.model.js";

import OwnerProfile from "../../../models/personas/users/owner/owner.model.js";
import BrokerProfile from "../../../models/personas/users/broker/broker.model.js";
import ServiceProviderProfile from "../../../models/personas/users/serviceProvider/serviceProvider.model.js";

import {
  createPortfolio,
  updatePortfolio,
  deletePortfolio,
  getPortfolioById,
  getPortfolioByProfile,
} from "./portfolio.service.js";

const MONGODB_TEST_URI = process.env.MONGODB_TEST_URI;

const describeIntegration = describe.skipIf(!MONGODB_TEST_URI);

describeIntegration(
  "Portfolio Service Integration",
  () => {
    const suffix = randomUUID();

    let isConnected = false;

    const createdIds = {
      portfolios: [],
      owners: [],
      brokers: [],
      serviceProviders: [],
    };

    let ownerProfile;
    let brokerProfile;
    let serviceProviderProfile;

    async function createTestPortfolio(profileType, profileId, overrides = {}) {
      const portfolio = await createPortfolio({
        profile_type: profileType,
        profile_id: profileId,
        ...overrides,
      });

      createdIds.portfolios.push(portfolio._id);

      return portfolio;
    }

    beforeAll(async () => {
      const dnsServers = process.env.MONGODB_DNS_SERVERS?.split(",")
        .map((server) => server.trim())
        .filter(Boolean);

      if (dnsServers?.length) {
        dns.setServers(dnsServers);
      }

      if (
        typeof MONGODB_TEST_URI !== "string" ||
        !/^mongodb(\+srv)?:\/\//.test(MONGODB_TEST_URI)
      ) {
        throw new Error(
          "Invalid MONGODB_TEST_URI. " +
            "It must start with mongodb:// or mongodb+srv://",
        );
      }

      await mongoose.connect(MONGODB_TEST_URI, {
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
      });

      isConnected = true;

      await Promise.all([
        Portfolio.init(),
        OwnerProfile.init(),
        BrokerProfile.init(),
        ServiceProviderProfile.init(),
      ]);
    }, 30000);

    // Create fresh profile fixtures before every test.
    beforeEach(async () => {
      ownerProfile = await OwnerProfile.create({
        user_id: new mongoose.Types.ObjectId(),
        business_name: `Owner ${suffix}`,
      });

      createdIds.owners.push(ownerProfile._id);

      brokerProfile = await BrokerProfile.create({
        user_id: new mongoose.Types.ObjectId(),
        broker_type: "independent",
        business_name: `Broker ${suffix}`,
        languages: ["ar", "en"],
      });

      createdIds.brokers.push(brokerProfile._id);

      serviceProviderProfile = await ServiceProviderProfile.create({
        user_id: new mongoose.Types.ObjectId(),
        business_name: `Service Provider ${suffix}`,
        languages: ["ar", "en"],
      });

      createdIds.serviceProviders.push(serviceProviderProfile._id);
    });

    afterAll(async () => {
      if (!isConnected) {
        return;
      }

      try {
        await Promise.all([
          Portfolio.deleteMany({
            _id: { $in: createdIds.portfolios },
          }),

          OwnerProfile.deleteMany({
            _id: { $in: createdIds.owners },
          }),

          BrokerProfile.deleteMany({
            _id: { $in: createdIds.brokers },
          }),

          ServiceProviderProfile.deleteMany({
            _id: { $in: createdIds.serviceProviders },
          }),
        ]);
      } finally {
        await mongoose.disconnect();
        isConnected = false;
      }
    }, 30000);

    describe("createPortfolio", () => {
      it("should create an owner portfolio", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
        );

        expect(portfolio.profile_type).toBe("OwnerProfile");

        expect(portfolio.profile_id.toString()).toBe(
          ownerProfile._id.toString(),
        );
      });

      it("should create a broker portfolio", async () => {
        const portfolio = await createTestPortfolio(
          "BrokerProfile",
          brokerProfile._id,
        );

        expect(portfolio.profile_type).toBe("BrokerProfile");

        expect(portfolio.profile_id.toString()).toBe(
          brokerProfile._id.toString(),
        );
      });

      it("should create a service provider portfolio", async () => {
        const portfolio = await createTestPortfolio(
          "ServiceProviderProfile",
          serviceProviderProfile._id,
        );

        expect(portfolio.profile_type).toBe("ServiceProviderProfile");

        expect(portfolio.profile_id.toString()).toBe(
          serviceProviderProfile._id.toString(),
        );
      });

      it("should create a portfolio with optional fields", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
          {
            cover_image: "uploads/cover.jpg",
            avatar_image: "uploads/avatar.jpg",
            description: "My professional portfolio.",
          },
        );

        expect(portfolio.cover_image).toBe("uploads/cover.jpg");
        expect(portfolio.avatar_image).toBe("uploads/avatar.jpg");
        expect(portfolio.description).toBe("My professional portfolio.");
      });

      it("should reject an unsupported profile type", async () => {
        await expect(
          createPortfolio({
            profile_type: "User",
            profile_id: ownerProfile._id,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_PROFILE_TYPE",
        });
      });

      it("should reject a missing profile type", async () => {
        await expect(
          createPortfolio({
            profile_id: ownerProfile._id,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_PROFILE_TYPE",
        });
      });

      it("should reject an invalid profile ID", async () => {
        await expect(
          createPortfolio({
            profile_type: "OwnerProfile",
            profile_id: "invalid-id",
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a missing profile", async () => {
        await expect(
          createPortfolio({
            profile_type: "OwnerProfile",
            profile_id: new mongoose.Types.ObjectId(),
          }),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject a duplicate portfolio for the same profile", async () => {
        const profile = await OwnerProfile.create({
          user_id: new mongoose.Types.ObjectId(),
          business_name: `Duplicate Owner ${suffix}`,
        });

        createdIds.owners.push(profile._id);

        await createTestPortfolio("OwnerProfile", profile._id);

        await expect(
          createPortfolio({
            profile_type: "OwnerProfile",
            profile_id: profile._id,
          }),
        ).rejects.toMatchObject({
          statusCode: 409,
          code: "PORTFOLIO_ALREADY_EXISTS",
        });
      });

      it("should reject unknown fields", async () => {
        await expect(
          createPortfolio({
            profile_type: "OwnerProfile",
            profile_id: ownerProfile._id,
            unknown_field: true,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_PORTFOLIO_FIELDS",
        });
      });

      it("should reject non-object data", async () => {
        await expect(createPortfolio("invalid")).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_PORTFOLIO_DATA",
        });
      });
    });

    describe("updatePortfolio", () => {
      it("should update portfolio information", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
        );

        const updated = await updatePortfolio(portfolio._id, {
          cover_image: "uploads/new-cover.jpg",
          description: "Updated portfolio description.",
        });

        expect(updated.cover_image).toBe("uploads/new-cover.jpg");

        expect(updated.description).toBe("Updated portfolio description.");
      });

      it("should allow clearing optional fields", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
          {
            description: "Existing description.",
          },
        );

        const updated = await updatePortfolio(portfolio._id, {
          description: null,
        });

        expect(updated.description).toBeNull();
      });

      it("should reject changing profile ownership", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
        );

        await expect(
          updatePortfolio(portfolio._id, {
            profile_id: brokerProfile._id,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_PORTFOLIO_FIELDS",
        });
      });

      it("should reject changing profile type", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
        );

        await expect(
          updatePortfolio(portfolio._id, {
            profile_type: "BrokerProfile",
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_PORTFOLIO_FIELDS",
        });
      });

      it("should reject an invalid portfolio ID", async () => {
        await expect(
          updatePortfolio("invalid-id", {
            description: "Updated",
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a missing portfolio", async () => {
        await expect(
          updatePortfolio(new mongoose.Types.ObjectId(), {
            description: "Updated",
          }),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject unsupported update fields", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
        );

        await expect(
          updatePortfolio(portfolio._id, {
            unknown_field: true,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_PORTFOLIO_FIELDS",
        });
      });

      it("should reject non-object updates", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
        );

        await expect(
          updatePortfolio(portfolio._id, "invalid"),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_PORTFOLIO_DATA",
        });
      });
    });

    describe("deletePortfolio", () => {
      it("should delete an existing portfolio", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
        );

        const deleted = await deletePortfolio(portfolio._id);

        expect(deleted._id.toString()).toBe(portfolio._id.toString());

        const found = await Portfolio.findById(portfolio._id);

        expect(found).toBeNull();
      });

      it("should reject an invalid portfolio ID", async () => {
        await expect(deletePortfolio("invalid-id")).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a missing portfolio", async () => {
        await expect(
          deletePortfolio(new mongoose.Types.ObjectId()),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });
    });

    describe("getPortfolioById", () => {
      it("should retrieve a portfolio by ID", async () => {
        const portfolio = await createTestPortfolio(
          "BrokerProfile",
          brokerProfile._id,
        );

        const result = await getPortfolioById(portfolio._id);

        expect(result._id.toString()).toBe(portfolio._id.toString());
      });

      it("should reject an invalid portfolio ID", async () => {
        await expect(getPortfolioById("invalid-id")).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a missing portfolio", async () => {
        await expect(
          getPortfolioById(new mongoose.Types.ObjectId()),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });
    });

    describe("getPortfolioByProfile", () => {
      it("should retrieve an owner portfolio", async () => {
        const portfolio = await createTestPortfolio(
          "OwnerProfile",
          ownerProfile._id,
        );

        const result = await getPortfolioByProfile(
          "OwnerProfile",
          ownerProfile._id,
        );

        expect(result._id.toString()).toBe(portfolio._id.toString());
      });

      it("should retrieve a broker portfolio", async () => {
        const portfolio = await createTestPortfolio(
          "BrokerProfile",
          brokerProfile._id,
        );

        const result = await getPortfolioByProfile(
          "BrokerProfile",
          brokerProfile._id,
        );

        expect(result._id.toString()).toBe(portfolio._id.toString());
      });

      it("should retrieve a service provider portfolio", async () => {
        const portfolio = await createTestPortfolio(
          "ServiceProviderProfile",
          serviceProviderProfile._id,
        );

        const result = await getPortfolioByProfile(
          "ServiceProviderProfile",
          serviceProviderProfile._id,
        );

        expect(result._id.toString()).toBe(portfolio._id.toString());
      });

      it("should reject an unsupported profile type", async () => {
        await expect(
          getPortfolioByProfile("User", ownerProfile._id),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_PROFILE_TYPE",
        });
      });

      it("should reject a missing profile", async () => {
        await expect(
          getPortfolioByProfile("OwnerProfile", new mongoose.Types.ObjectId()),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject a profile without a portfolio", async () => {
        const profile = await OwnerProfile.create({
          user_id: new mongoose.Types.ObjectId(),
          business_name: `Without Portfolio ${suffix}`,
        });

        createdIds.owners.push(profile._id);

        await expect(
          getPortfolioByProfile("OwnerProfile", profile._id),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });
    });
  },
  30000,
);



/*
ما تحقق:
- دعم Owner وBroker وServiceProvider.
- معرض واحد لكل Profile.
- إنشاء وتعديل وحذف واسترجاع المعارض.
- حماية هوية مالك المعرض من التغيير.
- معالجة المراجع غير الصالحة والملفات غير الموجودة والتكرار.
*/
