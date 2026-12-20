import { Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import { AuthenticatedRequest } from "../../middleware/auth.js";
import sendResponse from "../../utils/sendResponse.js";
import { RunCodeServices } from "./runCode.service.js";

const runCode = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const result = await RunCodeServices.runCode(
      req.body,
      req.user!.id,
    );

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Code executed successfully",
      data: result,
    });
  },
);

export const RunCodeControllers = {
  runCode,
};
