
import { Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import { AuthenticatedRequest } from "../../middleware/auth.js";
import sendResponse from "../../utils/sendResponse.js";
import { AttemptServices } from "./attempt.service.js";

const startAttempt = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await AttemptServices.startAttempt(
      req.body,
      req.user!.id,
    );

    sendResponse(res, {
      statusCode: 201,
      success: true,
      message: "Assessment attempt started successfully",
      data: result,
    });
  },
);

const getMyAttempt = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await AttemptServices.getMyAttempt(
      Number(req.params.id),
      req.user!.id,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Attempt retrieved successfully",
      data: result,
    });
  },
);

const getMyResults = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await AttemptServices.getMyResults(
      req.user!.id,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "My results retrieved successfully",
      data: result,
    });
  },
);

const getAdminReports = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await AttemptServices.getAdminReports(req.user!.isDemo);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Admin reports retrieved successfully",
      data: result,
    });
  },
);


const getCompanyAssessmentResults = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await AttemptServices.getCompanyAssessmentResults(
      Number(req.params.assessmentId),
      req.user!.id,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Company assessment results retrieved successfully",
      data: result,
    });
  },
);

const evaluateSubmission = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await AttemptServices.evaluateSubmission(
      Number(req.params.submissionId),
      req.body,
      req.user!.id,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Written answer evaluated successfully",
      data: result,
    });
  },
);

const submitAttempt = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await AttemptServices.submitAttempt(
      Number(req.params.id),
      req.user!.id,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Assessment submitted successfully",
      data: result,
    });
  },
);

const recordCheatingActivity = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await AttemptServices.recordCheatingActivity(
      Number(req.params.id),
      req.user!.id,
      req.ip ?? null,
      req.get("user-agent") ?? null,
    );

    sendResponse(res, {
      statusCode: 201,
      success: true,
      message: "Cheating activity recorded successfully",
      data: result,
    });
  },
);

const getCompanyCheatingActivities = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await AttemptServices.getCompanyCheatingActivities(
      Number(req.params.assessmentId),
      req.user!.id,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Cheating activities retrieved successfully",
      data: result,
    });
  },
);

export const AttemptControllers = {
  evaluateSubmission,
  startAttempt,
  getMyAttempt,
  recordCheatingActivity,
  getMyResults,
  getCompanyAssessmentResults,
  getCompanyCheatingActivities,
  submitAttempt,
  getAdminReports,
};