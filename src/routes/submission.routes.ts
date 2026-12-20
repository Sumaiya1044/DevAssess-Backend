import { Router } from "express";
import auth from "../middleware/auth.js";
import authorize from "../middleware/authorize.js";
import validateRequest from "../middleware/validateRequest.js";
import { SubmissionControllers } from "../modules/submission/submission.controller.js";
import { SubmissionValidations } from "../modules/submission/submission.validation.js";
import { RunCodeControllers } from "../modules/submission/runCode.controller.js";

const router = Router();

router.post(
  "/run",
  auth,
  authorize("CANDIDATE"),
  validateRequest(SubmissionValidations.runCodeSchema),
  RunCodeControllers.runCode,
);

router.post(
  "/",
  auth,
  authorize("CANDIDATE"),
  validateRequest(SubmissionValidations.createSubmissionSchema),
  SubmissionControllers.createSubmission,
);

router.get(
  "/my-submissions",
  auth,
  authorize("CANDIDATE"),
  SubmissionControllers.getMySubmissions,
);

router.get(
  "/:id",
  auth,
  authorize("CANDIDATE"),
  validateRequest(SubmissionValidations.submissionIdSchema),
  SubmissionControllers.getMySubmission,
);

export default router;
