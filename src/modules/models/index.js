// ==========================================
// Address Models
// ==========================================

import Address from "./address/address.model.js";
import Building from "./address/building.model.js";
import City from "./address/city.model.js";
import Country from "./address/country.model.js";
import Region from "./address/region.model.js";
import Street from "./address/street.model.js";

// ==========================================
// Business Models
// ==========================================

import Portfolio from "./business/portfolio/portfolio.model.js";

// ==========================================
// Financial Models
// ==========================================

import Coupon from "./financial/coupon.model.js";
import CouponAssignment from "./financial/couponAssignment.model.js";
import CouponCategory from "./financial/couponCategory.model.js";
import CouponRedemption from "./financial/couponRedemption.model.js";
import CouponReservation from "./financial/couponReservation.model.js";
import Invoice from "./financial/invoice.model.js";
import Payment from "./financial/payment.model.js";
import Points from "./financial/points.model.js";
import Pricing from "./financial/pricing.model.js";
import Refund from "./financial/refund.model.js";
import Transaction from "./financial/transaction.model.js";
import Transfer from "./financial/transfer.model.js";
import Tax from "./financial/tax.model.js";
import Wallet from "./financial/wallet.model.js";

// ==========================================
// Staff Models
// ==========================================

import Permission from "./personas/staff/permission.model.js";
import Role from "./personas/staff/role.model.js";
import RoleAssignment from "./personas/staff/roleAssignment.model.js";
import StaffProfile from "./personas/staff/staff.model.js";

// ==========================================
// User Persona Models
// ==========================================

import BrokerProfile from "./personas/users/broker/broker.model.js";
import BrokerSetting from "./personas/users/broker/broker.setting.js";

import OwnerProfile from "./personas/users/owner/owner.model.js";
import OwnerSetting from "./personas/users/owner/owner.setting.js";

import ServiceProviderProfile from "./personas/users/serviceProvider/serviceProvider.model.js";
import ServiceProviderSetting from "./personas/users/serviceProvider/serviceProvider.setting.js";

import Service from "./personas/users/serviceProvider/service/service.model.js";
import ServiceCategory from "./personas/users/serviceProvider/service/serviceCategory.model.js";
import ServiceClassification from "./personas/users/serviceProvider/service/serviceClassification.model.js";

import UserAuthentication from "./personas/users/user/user.authentication.js";
import User from "./personas/users/user/user.model.js";
import UserSetting from "./personas/users/user/user.setting.js";

// ==========================================
// Property Models
// ==========================================

import Property from "./property/property.model.js";
import PropertyAmenity from "./property/propertyAmenity.model.js";
import PropertyCategory from "./property/propertyCategory.model.js";
import PropertyClassification from "./property/propertyClassification.model.js";

// ==========================================
// Subscription Models
// ==========================================

import Entitlement from "./subscription/entitlement.model.js";
import SubscriptionCategory from "./subscription/subscriptionCategory.model.js";
import SubscriptionPlan from "./subscription/subscriptionPlan.model.js";
import Subscription from "./subscription/subscription.model.js";

// ==========================================
// Social Models
// ==========================================

import Block from "./social/block.model.js";
import Comment from "./social/comment.model.js";
import Conversation from "./social/conversation.model.js";
import Favorite from "./social/favorite.model.js";
import Follow from "./social/follow.model.js";
import Like from "./social/like.model.js";
import Message from "./social/message.model.js";
import Post from "./social/post.model.js";
import Report from "./social/report.model.js";
import Review from "./social/review.model.js";
import Share from "./social/share.model.js";

// ==========================================
// Wish Models
// ==========================================

import Wish from "./wish/wish.model.js";

// ==========================================
// Notification Models
// ==========================================

import Notification from "./notification/notification.model.js";

// ==========================================
// WalletTopUp Models
// ==========================================

import WalletTopUpRequest from "./financial/walletTopUpRequest.model.js";

// ==========================================
// Registered Models
// ==========================================

export const registeredModels = Object.freeze([
  Address,
  Building,
  City,
  Country,
  Region,
  Street,
  Portfolio,
  Coupon,
  CouponAssignment,
  CouponCategory,
  CouponReservation,
  CouponRedemption,
  Invoice,
  Payment,
  Points,
  Pricing,
  Refund,
  Tax,
  Transaction,
  Transfer,
  Permission,
  Role,
  RoleAssignment,
  StaffProfile,
  BrokerProfile,
  BrokerSetting,
  OwnerProfile,
  OwnerSetting,
  ServiceProviderProfile,
  ServiceProviderSetting,
  Service,
  ServiceCategory,
  ServiceClassification,
  User,
  UserAuthentication,
  UserSetting,
  Notification,
  Property,
  PropertyAmenity,
  PropertyCategory,
  PropertyClassification,
  SubscriptionCategory,
  Subscription,
  SubscriptionPlan,
  Entitlement,
  Block,
  Comment,
  Conversation,
  Favorite,
  Follow,
  Like,
  Message,
  Post,
  Report,
  Review,
  Share,
  Wish,
  Wallet,
  WalletTopUpRequest,
]);

export default registeredModels;
