import { NextFunction, Response } from "express";
import { AuthenticatedRequest } from "./auth.js";

const blockDemoAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  if (req.user?.isDemo && req.user.role === "ADMIN") {
    return res.status(403).json({
      success: false,
      message: "This action is unavailable for demo admin",
    });
  }

  next();
};

export default blockDemoAdmin;
