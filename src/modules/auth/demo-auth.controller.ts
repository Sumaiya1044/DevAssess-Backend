import { Request, Response } from "express";
import sendResponse from "../../utils/sendResponse.js";
import { DemoAuthServices } from "./demo-auth.service.js";

const login = async (req: Request, res: Response) => {
  const { role, password } = req.body;

  if (!["ADMIN", "COMPANY", "CANDIDATE"].includes(role) ||
      typeof password !== "string" || !password) {
    return res.status(400).json({
      success: false,
      message: "Valid role and password are required",
      errors: [],
    });
  }

  const result = await DemoAuthServices.demoLogin(role, password);

  return sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Demo login successful",
    data: result,
  });
};

export const DemoAuthControllers = { login };
