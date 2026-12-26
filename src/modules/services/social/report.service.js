import Report, {
  REPORT_TARGET_TYPES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_PRIORITIES,
} from "../../models/social/report.model.js";

import {
  normalizeObjectId,
  findActiveUserOrThrow,
  findSocialTargetOrThrow,
} from "./social.helpers.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const FINAL_REPORT_STATUSES = new Set(["resolved", "dismissed", "canceled"]);

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Normalize pagination options.
function getPagination(options = {}) {
  const pageValue = Number(options.page);
  const limitValue = Number(options.limit);

  const page = Number.isFinite(pageValue)
    ? Math.max(1, Math.floor(pageValue || DEFAULT_PAGE))
    : DEFAULT_PAGE;

  const limit = Number.isFinite(limitValue)
    ? Math.min(MAX_LIMIT, Math.max(1, Math.floor(limitValue || DEFAULT_LIMIT)))
    : DEFAULT_LIMIT;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

// Find an existing report.
async function findReportOrThrow(reportId) {
  const normalizedReportId = normalizeObjectId(reportId, "reportId");
  const report = await Report.findById(normalizedReportId);

  if (!report) {
    throw NotFound("Report not found.");
  }

  return report;
}

// Reject modifications to finalized reports.
function assertReportIsOpen(report) {
  if (FINAL_REPORT_STATUSES.has(report.status)) {
    throw new AppError(
      409,
      "This report is already closed.",
      "REPORT_ALREADY_CLOSED",
    );
  }
}

// Create a report.
export async function createReport(
  reporterId,
  { targetType, targetId, title, reasonCode, description, evidence } = {},
) {
  const reporter = normalizeObjectId(reporterId, "reporterId");

  await findActiveUserOrThrow(reporter);

  if (!REPORT_TARGET_TYPES.includes(targetType)) {
    throw new AppError(
      400,
      "Invalid report target type.",
      "INVALID_REPORT_TARGET_TYPE",
    );
  }

  const target = await findSocialTargetOrThrow(targetType, targetId);

  if (targetType === "User" && reporter.equals(target._id)) {
    throw new AppError(
      400,
      "You cannot report your own account.",
      "SELF_REPORT_NOT_ALLOWED",
    );
  }

  return Report.create({
    reporter,
    targetType,
    targetId: target._id,
    title,
    reasonCode,
    description,
    evidence,
  });
}

// Cancel an open report by its owner.
export async function cancelReport(reportId, reporterId) {
  const reporter = normalizeObjectId(reporterId, "reporterId");
  const report = await findReportOrThrow(reportId);

  if (!report.reporter.equals(reporter)) {
    throw new AppError(
      403,
      "You can only cancel your own reports.",
      "REPORT_ACCESS_DENIED",
    );
  }

  if (report.status !== "open") {
    throw new AppError(
      409,
      "Only open reports can be canceled.",
      "REPORT_CANNOT_BE_CANCELED",
    );
  }

  report.status = "canceled";
  report.closedAt = new Date();

  await report.save();

  return report;
}

// Assign a report to a moderator.
export async function assignReport(reportId, moderatorId) {
  const moderator = normalizeObjectId(moderatorId, "moderatorId");

  await findActiveUserOrThrow(moderator);

  const report = await findReportOrThrow(reportId);

  assertReportIsOpen(report);

  report.assignedTo = moderator;
  report.status = "under_review";
  report.reviewedAt ??= new Date();

  await report.save();

  return report;
}

// Update report moderation status and priority.
export async function updateReportStatus(
  reportId,
  { status, priority, resolutionNote } = {},
) {
  const report = await findReportOrThrow(reportId);

  assertReportIsOpen(report);

  if (status !== undefined && !REPORT_STATUSES.includes(status)) {
    throw new AppError(400, "Invalid report status.", "INVALID_REPORT_STATUS");
  }

  if (status === "canceled") {
    throw new AppError(
      400,
      "Reports must be canceled by their owners.",
      "REPORT_CANCELLATION_RESTRICTED",
    );
  }

  if (priority !== undefined && !REPORT_PRIORITIES.includes(priority)) {
    throw new AppError(
      400,
      "Invalid report priority.",
      "INVALID_REPORT_PRIORITY",
    );
  }

  if (status !== undefined) {
    report.status = status;
  }

  if (priority !== undefined) {
    report.priority = priority;
  }

  if (resolutionNote !== undefined) {
    report.resolutionNote = resolutionNote;
  }

  const now = new Date();

  if (
    report.status === "under_review" ||
    FINAL_REPORT_STATUSES.has(report.status)
  ) {
    report.reviewedAt ??= now;
  }

  if (report.status === "resolved") {
    report.resolvedAt = now;
    report.closedAt = now;
  } else if (report.status === "dismissed") {
    report.closedAt = now;
  }

  await report.save();

  return report;
}

// Get a report by ID.
export async function getReportById(reportId) {
  const normalizedReportId = normalizeObjectId(reportId, "reportId");

  const report = await Report.findById(normalizedReportId)
    .populate({
      path: "reporter",
      select: "display_name avatar account_status",
    })
    .populate({
      path: "assignedTo",
      select: "display_name avatar account_status",
    })
    .lean();

  if (!report) {
    throw NotFound("Report not found.");
  }

  return report;
}

// Get reports submitted by a specific user.
export async function getMyReports(reporterId, options = {}) {
  const reporter = normalizeObjectId(reporterId, "reporterId");

  const { page, limit, skip } = getPagination(options);
  const filter = { reporter };

  const [reports, total] = await Promise.all([
    Report.find(filter)
      .populate({ path: "targetId" })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Report.countDocuments(filter),
  ]);

  return {
    data: reports,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// Get and filter reports for moderation.
export async function getReports(options = {}) {
  const {
    status,
    priority,
    reasonCode,
    targetType,
    targetId,
    reporterId,
    assignedTo,
    page,
    limit,
  } = options;

  const pagination = getPagination({ page, limit });
  const filter = {};

  if (status !== undefined && !REPORT_STATUSES.includes(status)) {
    throw new AppError(400, "Invalid report status.", "INVALID_REPORT_STATUS");
  }

  if (priority !== undefined && !REPORT_PRIORITIES.includes(priority)) {
    throw new AppError(
      400,
      "Invalid report priority.",
      "INVALID_REPORT_PRIORITY",
    );
  }

  if (reasonCode !== undefined && !REPORT_REASONS.includes(reasonCode)) {
    throw new AppError(400, "Invalid report reason.", "INVALID_REPORT_REASON");
  }

  if (targetType !== undefined && !REPORT_TARGET_TYPES.includes(targetType)) {
    throw new AppError(
      400,
      "Invalid report target type.",
      "INVALID_REPORT_TARGET_TYPE",
    );
  }

  if (status !== undefined) {
    filter.status = status;
  }

  if (priority !== undefined) {
    filter.priority = priority;
  }

  if (reasonCode !== undefined) {
    filter.reasonCode = reasonCode;
  }

  if (targetType !== undefined) {
    filter.targetType = targetType;
  }

  if (targetId !== undefined) {
    filter.targetId = normalizeObjectId(targetId, "targetId");
  }

  if (reporterId !== undefined) {
    filter.reporter = normalizeObjectId(reporterId, "reporterId");
  }

  if (assignedTo !== undefined) {
    filter.assignedTo = normalizeObjectId(assignedTo, "assignedTo");
  }

  const [reports, total] = await Promise.all([
    Report.find(filter)
      .populate({
        path: "reporter",
        select: "display_name avatar account_status",
      })
      .populate({
        path: "assignedTo",
        select: "display_name avatar account_status",
      })
      .sort({ createdAt: 1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),

    Report.countDocuments(filter),
  ]);

  return {
    data: reports,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit),
    },
  };
}

/*
تصميم الخدمة
سنبني الخدمة حول دورة حياة البلاغ (Report Lifecycle):
1. createReport — إنشاء بلاغ والتحقق من المبلّغ والهدف.
2. cancelReport — إلغاء البلاغ من صاحبه.
3. assignReport — إسناد البلاغ إلى مستخدم مسؤول عن مراجعته.
4. updateReportStatus — تحديث حالة البلاغ وإدارة تواريخ المراجعة والمعالجة.
5. getReportById — جلب بلاغ محدد.
6. getMyReports — جلب بلاغات المستخدم.
7. getReports — جلب البلاغات مع خيارات التصفية والترقيم، لاستخدامها في لوحة الإدارة.
سنبقي صلاحيات المشرفين (Moderator Authorization) ضمن طبقة Middleware/RBAC، ولن نضع افتراضات عن صلاحيات المستخدم داخل هذه الخدمة.

Design decisions — قرارات التصميم
- Polymorphic Reference: استخدمنا refPath لربط البلاغ بأنواع الأهداف الستة.
- Immutable Fields: لا يمكن تغيير صاحب البلاغ أو نوع الهدف أو معرّف الهدف بعد الإنشاء.
- Evidence: الحد الأقصى خمسة ملفات، مع التحقق من مسار التخزين ونوع الملف وحجمه.
- Moderation: فصلنا حالة البلاغ عن أولويته، وأضفنا حقول الإسناد والمراجعة والمعالجة.
- Indexes: أضفنا أربعة فهارس لتسريع سجل المستخدم، وسجل المورد، وقائمة المراجعة، وبلاغات المشرف.

ملاحظات التصميم
- createReport: يتحقق من نشاط المبلّغ ووجود الهدف، ويمنع الإبلاغ عن الحساب الشخصي.
- cancelReport: يسمح لصاحب البلاغ بإلغاء البلاغ المفتوح فقط.
- assignReport: يتحقق من وجود المستخدم المسؤول ونشاط حسابه. أما صلاحية كونه مشرفاً فتُفرض في RBAC/Middleware.
- updateReportStatus: يدير الحالة والأولوية وملاحظات المعالجة والتواريخ.
- getMyReports: يعرض بلاغات المستخدم فقط.
- getReports: يدعم فلاتر لوحة الإدارة والترقيم.
ملاحظة مهمة: لا نستخدم findSocialTargetOrThrow هنا، بل Resolver مستقل يدعم الأنواع الستة، ولا نغيّر social.helpers.js.

ملاحظات تصميمية مهمة بعد اضافة الانواع الستة
- SOCIAL_TARGET_MODELS أصبح المرجع المشترك الوحيد لتحديد نماذج الأهداف.
- REPORT_TARGET_TYPES مصدر التحقق من الأنواع المسموح بها في البلاغات.
- لم نضف صلاحيات المشرف داخل الخدمة؛ يجب أن تتولى طبقة Authorization — التفويض التحقق من صلاحية المستخدم قبل استدعاء عمليات الإدارة.
- حافظنا على دعم الأنواع الستة، بما فيها Comment وReview.
- لم نغيّر report.model.js أو أي خدمة اجتماعية ناجحة.
*/
