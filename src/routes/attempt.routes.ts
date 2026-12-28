
import { Router } from "express";
import auth from "../middleware/auth.js";
import authorize from "../middleware/authorize.js";
import validateRequest from "../middleware/validateRequest.js";
import { AttemptControllers } from "../modules/attempt/attempt.controller.js";
import { AttemptValidations } from "../modules/attempt/attempt.validation.js";

const router = Router();

router.post(
  "/start",
  auth,
  authorize("CANDIDATE"),
  validateRequest(AttemptValidations.startAttemptSchema),
  AttemptControllers.startAttempt,
);

router.post(
  "/:id/submit",
  auth,
  authorize("CANDIDATE"),
  validateRequest(AttemptValidations.attemptIdSchema),
  AttemptControllers.submitAttempt,
);

router.get(
  "/my-results",
  auth,
  authorize("CANDIDATE"),
  AttemptControllers.getMyResults,
);

router.get(
  "/assessment/:assessmentId/cheating-activities",
  auth,
  authorize("COMPANY"),
  AttemptControllers.getCompanyCheatingActivities,
);

router.get(
  "/assessment/:assessmentId/results",
  auth,
  authorize("COMPANY"),
  AttemptControllers.getCompanyAssessmentResults,
);

router.patch(
  "/submissions/:submissionId/evaluate",
  auth,
  authorize("COMPANY"),
  validateRequest(AttemptValidations.evaluateSubmissionSchema),
  AttemptControllers.evaluateSubmission,
);

router.get(
  "/admin/reports",
  auth,
  authorize("ADMIN"),
  AttemptControllers.getAdminReports,
);


router.post(
  "/:id/cheating-activity",
  auth,
  authorize("CANDIDATE"),
  validateRequest(AttemptValidations.cheatingActivitySchema),
  AttemptControllers.recordCheatingActivity,
);

router.get(
  "/:id",
  auth,
  authorize("CANDIDATE"),
  validateRequest(AttemptValidations.attemptIdSchema),
  AttemptControllers.getMyAttempt,
);

export default router;
