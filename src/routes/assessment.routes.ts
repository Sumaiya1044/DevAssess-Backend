import { Router } from "express";
import auth from "../middleware/auth.js";
import blockDemoAdmin from "../middleware/blockDemoAdmin.js";
import authorize from "../middleware/authorize.js";
import validateRequest from "../middleware/validateRequest.js";
import { AssessmentControllers } from "../modules/assessment/assessment.controller.js";
import { AssessmentValidations } from "../modules/assessment/assessment.validation.js";
import { AssessmentProblemControllers } from "../modules/assessment/assessmentProblem.controller.js";
import { AssessmentProblemValidations } from "../modules/assessment/assessmentProblem.validation.js";

const router = Router();
router.get(
  "/admin",
  auth,
  authorize("ADMIN"),
  AssessmentControllers.getAllAssessmentsForAdmin,
);

router.post(
  "/:id/problems",
  auth,
  authorize("ADMIN", "COMPANY"),
  blockDemoAdmin,
  validateRequest(AssessmentProblemValidations.addProblemToAssessmentSchema),
  AssessmentProblemControllers.addProblemToAssessment,
);

router.get(
  "/:id/problems",
  auth,
  authorize("ADMIN", "COMPANY"),
  blockDemoAdmin,
  validateRequest(AssessmentValidations.assessmentIdSchema),
  AssessmentProblemControllers.getAssessmentProblems,
);

router.get(
  "/:id/candidate-problems",
  auth,
  authorize("CANDIDATE"),
  validateRequest(AssessmentValidations.assessmentIdSchema),
  AssessmentProblemControllers.getCandidateAssessmentProblems,
);

router.post(
  "/",
  auth,
  authorize("ADMIN", "COMPANY"),
  blockDemoAdmin,
  validateRequest(AssessmentValidations.createAssessmentSchema),
  AssessmentControllers.createAssessment,
);

router.get(
  "/",
  validateRequest(AssessmentValidations.assessmentListQuerySchema),
  AssessmentControllers.getAllAssessments,
);

router.get(
  "/my-assessments",
  auth,
  authorize("COMPANY"),
  AssessmentControllers.getMyAssessments,
);

router.get(
  "/:id",
  validateRequest(AssessmentValidations.assessmentIdSchema),
  AssessmentControllers.getSingleAssessment,
);

router.post(
  "/:id/publish",
  auth,
  authorize("ADMIN", "COMPANY"),
  blockDemoAdmin,
  validateRequest(AssessmentValidations.assessmentIdSchema),
  AssessmentControllers.publishAssessment,
);

router.patch(
  "/:id",
  auth,
  authorize("ADMIN", "COMPANY"),
  blockDemoAdmin,
  validateRequest(AssessmentValidations.updateAssessmentSchema),
  AssessmentControllers.updateAssessment,
);

router.delete(
  "/:id",
  auth,
  authorize("ADMIN", "COMPANY"),
  blockDemoAdmin,
  validateRequest(AssessmentValidations.assessmentIdSchema),
  AssessmentControllers.deleteAssessment,
);

export default router;
