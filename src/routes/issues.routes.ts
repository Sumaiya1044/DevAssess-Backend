import { Router } from "express";
import auth from "../middleware/auth.js";
import authorize from "../middleware/authorize.js";
import blockDemoAdmin from "../middleware/blockDemoAdmin.js";
import validateRequest from "../middleware/validateRequest.js";
import { IssueControllers } from "../modules/issues/issues.controller.js";
import {
  createIssueSchema,
  getIssuesSchema,
  issueIdSchema,
  updateIssueSchema,
} from "../modules/issues/issues.validation.js";

const router = Router();

router.post(
  "/",
  auth,
  authorize("ADMIN", "COMPANY"),
  blockDemoAdmin,
  validateRequest(createIssueSchema),
  IssueControllers.createIssue,
);

router.get(
  "/",
  validateRequest(getIssuesSchema),
  IssueControllers.getAllIssues,
);

router.get(
  "/:id",
  validateRequest(issueIdSchema),
  IssueControllers.getSingleIssue,
);

router.patch(
  "/:id",
  auth,
  authorize("ADMIN", "COMPANY"),
  blockDemoAdmin,
  validateRequest(updateIssueSchema),
  IssueControllers.updateIssue,
);

router.delete(
  "/:id",
  auth,
  authorize("ADMIN"),
  blockDemoAdmin,
  validateRequest(issueIdSchema),
  IssueControllers.deleteIssue,
);

export default router;
