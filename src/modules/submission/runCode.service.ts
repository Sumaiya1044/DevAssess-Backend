import { db } from "../../prisma/db.js";
import AppError from "../../utils/AppError.js";
import { Judge0Services } from "./judge0.service.js";

interface RunCodePayload {
  attemptId: number;
  assessmentQuestionId: number;
  code: string;
  language: string;
  input?: string;
}

const runCode = async (
  payload: RunCodePayload,
  candidateId: number,
) => {
  const attempt = await db.orm.public.Attempt
    .where({ id: payload.attemptId })
    .first();

  if (!attempt || attempt.candidateId !== candidateId) {
    throw new AppError(404, "Attempt not found");
  }

  if (attempt.status !== "IN_PROGRESS") {
    throw new AppError(400, "Attempt is not in progress");
  }

  if (
    attempt.expiresAt &&
    new Date(attempt.expiresAt).getTime() <= Date.now()
  ) {
    await db.orm.public.Attempt
      .where({ id: attempt.id })
      .update({ status: "EXPIRED" });

    throw new AppError(400, "Attempt time has expired");
  }

  const assessmentQuestion = await db.orm.public.AssessmentQuestion
    .where({
      id: payload.assessmentQuestionId,
      assessmentId: attempt.assessmentId,
    })
    .first();

  if (!assessmentQuestion) {
    throw new AppError(404, "Question is not part of this assessment");
  }

  const question = await db.orm.public.Question
    .where({ id: assessmentQuestion.questionId })
    .first();

  if (!question || question.type !== "CODING") {
    throw new AppError(400, "Code execution is only available for coding questions");
  }

  const result = await Judge0Services.executeCode({
    code: payload.code,
    language: payload.language,
    input: payload.input ?? "",
  });

  return result;
};

export const RunCodeServices = {
  runCode,
};
