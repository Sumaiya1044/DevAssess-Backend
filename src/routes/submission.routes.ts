import { Router } from "express";
import rateLimit from "express-rate-limit";
import auth from "../middleware/auth.js";
import authorize from "../middleware/authorize.js";
import validateRequest from "../middleware/validateRequest.js";
import { SubmissionControllers } from "../modules/submission/submission.controller.js";
import { SubmissionValidations } from "../modules/submission/submission.validation.js";
import { RunCodeControllers } from "../modules/submission/runCode.controller.js";

const router = Router();

const submissionLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many submission requests. Please try again later.",
    errors: [],
  },
});

const runCodeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many code execution requests. Please try again later.",
    errors: [],
  },
});

router.post(
  "/run",
  runCodeLimiter,
  auth,
  authorize("CANDIDATE"),
  validateRequest(SubmissionValidations.runCodeSchema),
  RunCodeControllers.runCode,
);

router.post(
  "/",
  submissionLimiter,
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
