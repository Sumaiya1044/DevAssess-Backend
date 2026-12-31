import { db } from "../../prisma/db.js";
import AppError from "../../utils/AppError.js";
import { CodingEvaluationServices } from "../submission/codingEvaluation.service.js";

interface StartAttemptPayload {
  assessmentId: number;
}

const normalizeAnswer = (value: unknown) => {
  if (value === null || value === undefined) return "";

  let answer: string;

  if (typeof value === "string") {
    const trimmed = value.trim();
    try {
      const parsed = JSON.parse(trimmed);
      answer = typeof parsed === "string" ? parsed.trim() : trimmed;
    } catch {
      answer = trimmed;
    }
  } else {
    answer = JSON.stringify(value).trim();
  }

  return answer.toLowerCase().replace(/^[a-d]\s*[.)-]\s*/, "").trim();
};

const startAttempt = async (

  payload: StartAttemptPayload,
  candidateId: number,
) => {
  const assessment = await db.orm.public.Assessment
    .where({ id: payload.assessmentId })
    .first();

  if (!assessment || assessment.deletedAt) {
    throw new AppError(404, "Assessment not found");
  }

  if (assessment.status !== "PUBLISHED") {
    throw new AppError(400, "Only published assessments can be attempted");
  }

  const now = Date.now();

  // Check assessment availability
  if (assessment.startsAt && new Date(assessment.startsAt).getTime() > now) {
    throw new AppError(400, "Assessment has not started yet");
  }

  if (assessment.endsAt && new Date(assessment.endsAt).getTime() <= now) {
    throw new AppError(400, "Assessment has already ended");
  }

  // Verify payment and active access grant for paid assessments
  if (Number(assessment.price) > 0) {
    const accessGrant = await db.orm.public.AssessmentAccessGrant
      .where({
        userId: candidateId,
        assessmentId: payload.assessmentId,
        status: "ACTIVE",
      })
      .first();

    if (!accessGrant) {
      throw new AppError(403, "Active assessment access is required");
    }

    const payment = await db.orm.public.Payment
      .where({
        id: accessGrant.paymentId,
        userId: candidateId,
        assessmentId: payload.assessmentId,
        provider: "BKASH",
        status: "PAID",
      })
      .first();

    if (
      !payment ||
      Math.abs(Number(payment.amount) - Number(assessment.price)) >= 0.001 ||
      payment.currency !== "BDT"
    ) {
      throw new AppError(403, "Valid payment is required");
    }
  }

  // Verify invitation only for invitation-based assessments
  if (assessment.accessType === "INVITATION") {
    const invitation = await db.orm.public.Invitation
      .where({
        assessmentId: payload.assessmentId,
        candidateId,
      })
      .first();

    if (!invitation) {
      throw new AppError(403, "You are not invited to this assessment");
    }

    if (invitation.status !== "ACCEPTED") {
      throw new AppError(
        403,
        "You must accept the invitation before starting the assessment",
      );
    }

    if (
      invitation.expiresAt &&
      new Date(invitation.expiresAt).getTime() <= now
    ) {
      await db.orm.public.Invitation
        .where({ id: invitation.id })
        .update({ status: "EXPIRED" });

      throw new AppError(400, "Assessment invitation has expired");
    }
  }

  return db.transaction(async (tx) => {
    // Allow only one free assessment per candidate
    if (Number(assessment.price) <= 0) {
      const candidateAttempts = await tx.orm.public.Attempt
        .where({ candidateId })
        .all();

      candidateAttempts.sort(
        (a, b) => new Date(a.startedAt ?? a.createdAt).getTime() - new Date(b.startedAt ?? b.createdAt).getTime(),
      );

      let usedFreeAssessmentId: number | null = null;

      for (const candidateAttempt of candidateAttempts) {
        const previousAssessment = await tx.orm.public.Assessment
          .where({ id: candidateAttempt.assessmentId })
          .first();

        if (previousAssessment && Number(previousAssessment.price) <= 0) {
          usedFreeAssessmentId = candidateAttempt.assessmentId;
          break;
        }
      }

      if (
        usedFreeAssessmentId !== null &&
        usedFreeAssessmentId !== payload.assessmentId
      ) {
        throw new AppError(
          403,
          "Your free assessment trial has already been used. Please pay to access another assessment.",
        );
      }
    }

    const attempts = await tx.orm.public.Attempt
      .where({
        assessmentId: payload.assessmentId,
        candidateId,
      })
      .all();

    const now = Date.now();

    const activeAttempt = attempts.find(
      (attempt) =>
        attempt.status === "IN_PROGRESS" && attempt.expiresAt !== null &&
        new Date(attempt.expiresAt).getTime() > now,
    );

    const expiredAttempts = attempts.filter(
      (attempt) =>
        attempt.status === "IN_PROGRESS" && attempt.expiresAt !== null &&
        new Date(attempt.expiresAt).getTime() <= now,
    );

    for (const expiredAttempt of expiredAttempts) {
      await tx.orm.public.Attempt
        .where({ id: expiredAttempt.id })
        .update({ status: "EXPIRED" });
    }

    if (activeAttempt) {
      return activeAttempt;
    }

    const completedAttempts = attempts.filter(
      (attempt) =>
        attempt.status === "SUBMITTED" || attempt.status === "EXPIRED",
    );

    if (completedAttempts.length >= assessment.maxAttempts) {
      throw new AppError(400, "Maximum attempt limit has been reached");
    }

    const attemptNumber = attempts.length + 1;
    const startedAt = new Date();
    const expiresAt = new Date(
      startedAt.getTime() + assessment.durationMinutes * 60 * 1000,
    );

    if (
      assessment.endsAt &&
      expiresAt.getTime() > new Date(assessment.endsAt).getTime()
    ) {
      expiresAt.setTime(new Date(assessment.endsAt).getTime());
    }

    try {
      return await tx.orm.public.Attempt.create({
        assessmentId: payload.assessmentId,
        candidateId,
        attemptNumber,
        status: "IN_PROGRESS",
        startedAt: startedAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
      });
    } catch (error) {
      throw new AppError(
        409,
        "Unable to start attempt because another attempt was created concurrently",
      );
    }
  });
};

const getMyAttempt = async (
  attemptId: number,
  candidateId: number,
) => {
  const attempt = await db.orm.public.Attempt
    .where({ id: attemptId })
    .first();

  if (!attempt || attempt.candidateId !== candidateId) {
    throw new AppError(404, "Attempt not found");
  }

  return attempt;
};


const recordCheatingActivity = async (
  attemptId: number,
  candidateId: number,
  ipAddress: string | null,
  userAgent: string | null,
) => {
  const attempt = await getMyAttempt(attemptId, candidateId);

  if (attempt.status !== "IN_PROGRESS") {
    throw new AppError(
      400,
      "Cheating activity can only be recorded for an active attempt",
    );
  }

  const activity = await db.orm.public.AuditLog.create({
    actorId: candidateId,
    action: "TAB_SWITCH",
    entityType: "Attempt",
    entityId: String(attemptId),
    metadata: {
      activity: "Candidate switched browser tab",
      attemptId,
      assessmentId: attempt.assessmentId,
    },
    ipAddress,
    userAgent,
  });

  return activity;
};

const getMyResults = async (candidateId: number) => {
  const attempts = await db.orm.public.Attempt
    .where({ candidateId })
    .all();

  const now = Date.now();

  for (const attempt of attempts) {
    if (
      attempt.status === "IN_PROGRESS" &&
      attempt.expiresAt !== null &&
      new Date(attempt.expiresAt).getTime() <= now
    ) {
      await db.orm.public.Attempt
        .where({ id: attempt.id })
        .update({ status: "EXPIRED" });
    }
  }

  const results = [];

  for (const attempt of attempts) {
    const result = await db.orm.public.Result
      .where({ attemptId: attempt.id })
      .first();

    const assessment = await db.orm.public.Assessment
      .where({ id: attempt.assessmentId })
      .first();

    const submissions = await db.orm.public.Submission
      .where({ attemptId: attempt.id })
      .all();

    const writtenSubmissions = [];

    for (const submission of submissions) {
      const assessmentQuestion = await db.orm.public.AssessmentQuestion
        .where({ id: submission.assessmentQuestionId })
        .first();

      if (!assessmentQuestion) continue;

      const question = await db.orm.public.Question
        .where({ id: assessmentQuestion.questionId })
        .first();

      if (!question || question.type !== "WRITTEN") continue;

      writtenSubmissions.push({
        questionId: question.id,
        title: question.title,
        score: submission.score,
        feedback: submission.feedback,
        status: submission.status,
      });
    }

    results.push({
      attemptId: attempt.id,
      assessmentId: attempt.assessmentId,
      assessmentTitle: assessment?.title ?? "Assessment",
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      score: attempt.score,
      result: result ?? null,
      writtenSubmissions,
    });
  }

  return results;
};
const submitAttempt = async (
  attemptId: number,
  candidateId: number,
) => {
  const attempt = await db.orm.public.Attempt
    .where({ id: attemptId })
    .first();

  if (!attempt || attempt.candidateId !== candidateId) {
    throw new AppError(404, "Attempt not found");
  }

  if (attempt.status !== "IN_PROGRESS") {
    throw new AppError(
      400,
      `Attempt cannot be submitted because its status is ${attempt.status}`,
    );
  }

  if (
    attempt.expiresAt &&
    new Date(attempt.expiresAt).getTime() <= Date.now()
  ) {
    await db.orm.public.Attempt
      .where({ id: attempt.id })
      .update({
        status: "EXPIRED",
      });

    throw new AppError(400, "Attempt time has expired");
  }

  const assessment = await db.orm.public.Assessment
    .where({ id: attempt.assessmentId })
    .first();

  if (!assessment || assessment.deletedAt) {
    throw new AppError(404, "Assessment not found");
  }

  const assessmentQuestions = await db.orm.public.AssessmentQuestion
    .where({ assessmentId: attempt.assessmentId })
    .all();

  if (assessmentQuestions.length === 0) {
    throw new AppError(400, "Assessment has no questions");
  }

  const submissions = await db.orm.public.Submission
    .where({ attemptId: attempt.id })
    .all();

  let totalScore = 0;
  let maxScore = 0;
  let hasPendingEvaluation = false;

  const evaluatedSubmissions: Array<{
    id: number;
    score: number;
    feedback: string;
  }> = [];

  for (const assessmentQuestion of assessmentQuestions) {
    const question = await db.orm.public.Question
      .where({ id: assessmentQuestion.questionId })
      .first();

    if (!question || question.deletedAt) {
      continue;
    }

    const marks = assessmentQuestion.marksOverride ?? question.marks;
    maxScore += marks;

    const submission = submissions.find(
      (item) =>
        item.assessmentQuestionId === assessmentQuestion.id,
    );

    if (!submission) {
      continue;
    }

    if (submission.status !== "PENDING") {
      if (submission.score !== null && submission.score !== undefined) {
        totalScore += submission.score;
      }
      continue;
    }

    if (question.type === "MCQ") {
      const isCorrect =
        normalizeAnswer(submission.answer) ===
        normalizeAnswer(question.expectedAnswer);

      const score = isCorrect ? marks : 0;

      evaluatedSubmissions.push({
        id: submission.id,
        score,
        feedback: isCorrect ? "Correct answer" : "Incorrect answer",
      });

      totalScore += score;
    } else if (question.type === "CODING") {
      const evaluation = await CodingEvaluationServices.evaluateCodingSubmission(
        submission.code,
        submission.language,
        question.testCases,
        marks,
      );

      evaluatedSubmissions.push({
        id: submission.id,
        score: evaluation.score,
        feedback: evaluation.feedback,
      });

      totalScore += evaluation.score;
    } else {
      hasPendingEvaluation = true;
    }
  }

  const percentage =
    maxScore > 0 ? (totalScore / maxScore) * 100 : 0;

  const passingScore = assessment.passingScore ?? 0;

  const passed =
    !hasPendingEvaluation &&
    percentage >= passingScore;

  const submittedAt = new Date().toISOString();

  return db.transaction(async (tx) => {
    for (const submission of evaluatedSubmissions) {
      await tx.orm.public.Submission
        .where({ id: submission.id })
        .update({
          score: submission.score,
          feedback: submission.feedback,
          status: "EVALUATED",
          evaluatedAt: submittedAt,
          updatedAt: submittedAt,
        });
    }

    await tx.orm.public.Attempt
      .where({ id: attempt.id })
      .update({
        status: "SUBMITTED",
        submittedAt,
        score: totalScore,
      });

    const existingResult = await tx.orm.public.Result
      .where({ attemptId: attempt.id })
      .first();

    let result;

    if (existingResult) {
      result = await tx.orm.public.Result
        .where({ attemptId: attempt.id })
        .update({
          totalScore,
          maxScore,
          percentage,
          passed,
          updatedAt: submittedAt,
        });
    } else {
      result = await tx.orm.public.Result.create({
        attemptId: attempt.id,
        totalScore,
        maxScore,
        percentage,
        passed,
        updatedAt: submittedAt,
      });
    }

    return {
      attemptId: attempt.id,
      status: "SUBMITTED",
      totalScore,
      maxScore,
      percentage,
      passed,
      result,
    };
  });
};


const getCompanyAssessmentResults = async (
  assessmentId: number,
  userId: number,
) => {
  const company = await db.orm.public.Company
    .where({ ownerId: userId })
    .first();

  if (!company || company.deletedAt) {
    throw new AppError(404, "Company not found");
  }

  const assessment = await db.orm.public.Assessment
    .where({ id: assessmentId })
    .first();

  if (!assessment || assessment.deletedAt) {
    throw new AppError(404, "Assessment not found");
  }

  if (assessment.companyId !== company.id) {
    throw new AppError(
      403,
      "You can only view results for your own assessments",
    );
  }

  const attempts = await db.orm.public.Attempt
    .where({ assessmentId })
    .all();

  const results = [];

  for (const attempt of attempts) {
    if (attempt.status !== "SUBMITTED") {
      continue;
    }

    const result = await db.orm.public.Result
      .where({ attemptId: attempt.id })
      .first();

    if (!result) {
      continue;
    }

    const candidate = await db.orm.public.User
      .where({ id: attempt.candidateId })
      .first();

    const submissions = await db.orm.public.Submission
      .where({ attemptId: attempt.id })
      .all();

    const writtenSubmissions = [];

    for (const submission of submissions) {
      const assessmentQuestion = await db.orm.public.AssessmentQuestion
        .where({ id: submission.assessmentQuestionId })
        .first();

      if (!assessmentQuestion) continue;

      const question = await db.orm.public.Question
        .where({ id: assessmentQuestion.questionId })
        .first();

      if (!question || question.type !== "WRITTEN") continue;

      writtenSubmissions.push({
        submissionId: submission.id,
        assessmentQuestionId: assessmentQuestion.id,
        title: question.title,
        description: question.description,
        answer: submission.answer,
        score: submission.score,
        maxMarks: assessmentQuestion.marksOverride ?? question.marks,
        feedback: submission.feedback,
        status: submission.status,
      });
    }

    results.push({
      attemptId: attempt.id,
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
      writtenSubmissions,
      candidate: candidate
        ? {
            id: candidate.id,
            name: candidate.name,
            email: candidate.email,
          }
        : null,
      result,
    });
  }

  return {
    assessment: {
      id: assessment.id,
      title: assessment.title,
      passingScore: assessment.passingScore,
    },
    results,
  };
};

const evaluateSubmission = async (
  submissionId: number,
  payload: { score: number; feedback?: string },
  userId: number,
) => {
  const submission = await db.orm.public.Submission
    .where({ id: submissionId })
    .first();

  if (!submission) throw new AppError(404, "Submission not found");

  const attempt = await db.orm.public.Attempt
    .where({ id: submission.attemptId })
    .first();

  if (!attempt || attempt.status !== "SUBMITTED") {
    throw new AppError(400, "Only submitted attempts can be evaluated");
  }

  const assessment = await db.orm.public.Assessment
    .where({ id: attempt.assessmentId })
    .first();

  if (!assessment || assessment.deletedAt) {
    throw new AppError(404, "Assessment not found");
  }

  const company = await db.orm.public.Company
    .where({ ownerId: userId })
    .first();

  if (!company || company.deletedAt || assessment.companyId !== company.id) {
    throw new AppError(403, "You can only evaluate your own assessment submissions");
  }

  const assessmentQuestion = await db.orm.public.AssessmentQuestion
    .where({ id: submission.assessmentQuestionId })
    .first();

  if (!assessmentQuestion || assessmentQuestion.assessmentId !== assessment.id) {
    throw new AppError(404, "Assessment question not found");
  }

  const question = await db.orm.public.Question
    .where({ id: assessmentQuestion.questionId })
    .first();

  if (!question || question.deletedAt) {
    throw new AppError(404, "Question not found");
  }

  if (question.type !== "WRITTEN") {
    throw new AppError(400, "Only written answers can be evaluated manually");
  }

  const marks = assessmentQuestion.marksOverride ?? question.marks;

  if (payload.score > marks) {
    throw new AppError(400, "Score cannot exceed maximum marks");
  }

  const evaluatedAt = new Date().toISOString();

  return db.transaction(async (tx) => {
    await tx.orm.public.Submission
      .where({ id: submissionId })
      .update({
        score: payload.score,
        feedback: payload.feedback ?? "",
        status: "EVALUATED",
        evaluatedAt,
        updatedAt: evaluatedAt,
      });

    const assessmentQuestions = await tx.orm.public.AssessmentQuestion
      .where({ assessmentId: assessment.id })
      .all();

    const submissions = await tx.orm.public.Submission
      .where({ attemptId: attempt.id })
      .all();

    let totalScore = 0;
    let maxScore = 0;
    let hasPendingEvaluation = false;

    for (const item of assessmentQuestions) {
      const itemQuestion = await tx.orm.public.Question
        .where({ id: item.questionId })
        .first();

      if (!itemQuestion || itemQuestion.deletedAt) continue;

      maxScore += item.marksOverride ?? itemQuestion.marks;

      const itemSubmission = submissions.find(
        (entry) => entry.assessmentQuestionId === item.id,
      );

      if (!itemSubmission) continue;

      if (itemSubmission.status === "PENDING") {
        if (itemQuestion.type === "WRITTEN") hasPendingEvaluation = true;
        continue;
      }

      if (itemSubmission.score !== null && itemSubmission.score !== undefined) {
        totalScore += itemSubmission.score;
      }
    }

    const percentage = maxScore > 0 ? (totalScore / maxScore) * 100 : 0;
    const passed = !hasPendingEvaluation && percentage >= (assessment.passingScore ?? 0);

    await tx.orm.public.Attempt
      .where({ id: attempt.id })
      .update({ score: totalScore });

    const existingResult = await tx.orm.public.Result
      .where({ attemptId: attempt.id })
      .first();

    if (existingResult) {
      await tx.orm.public.Result
        .where({ attemptId: attempt.id })
        .update({ totalScore, maxScore, percentage, passed, updatedAt: evaluatedAt });
    } else {
      await tx.orm.public.Result.create({
        attemptId: attempt.id,
        totalScore,
        maxScore,
        percentage,
        passed,
        updatedAt: evaluatedAt,
      });
    }

    return {
      submissionId,
      score: payload.score,
      maxMarks: marks,
      feedback: payload.feedback ?? "",
      status: "EVALUATED",
      totalScore,
      maxScore,
      percentage,
      passed,
      evaluationPending: hasPendingEvaluation,
    };
  });
};


const getCompanyCheatingActivities = async (
  assessmentId: number,
  userId: number,
) => {
  const company = await db.orm.public.Company
    .where({ ownerId: userId })
    .first();

  if (!company || company.deletedAt) {
    throw new AppError(404, "Company not found");
  }

  const assessment = await db.orm.public.Assessment
    .where({ id: assessmentId })
    .first();

  if (!assessment || assessment.deletedAt) {
    throw new AppError(404, "Assessment not found");
  }

  if (assessment.companyId !== company.id) {
    throw new AppError(
      403,
      "You can only view activities for your own assessments",
    );
  }

  const attempts = await db.orm.public.Attempt
    .where({ assessmentId })
    .all();

  const attemptIds = new Set(attempts.map((attempt) => attempt.id));

  const logs = await db.orm.public.AuditLog
    .where({ action: "TAB_SWITCH", entityType: "Attempt" })
    .all();

  return logs
    .filter(
      (log) => log.entityId && attemptIds.has(Number(log.entityId)),
    )
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() -
        new Date(a.createdAt).getTime(),
    );
};

const getAdminReports = async (isDemo = false) => {
  const [assessments, attempts, results] = await Promise.all([
    db.orm.public.Assessment.all(),
    db.orm.public.Attempt.all(),
    db.orm.public.Result.all(),
  ]);

  const demoUser = isDemo ? await db.orm.public.User.where({ email: process.env.DEMO_COMPANY_EMAIL }).first() : null;
  const demoCompany = demoUser ? await db.orm.public.Company.where({ ownerId: demoUser.id }).first() : null;

  const activeAssessments = assessments.filter(
    (assessment) => !assessment.deletedAt && (!isDemo || assessment.companyId === demoCompany?.id),
  );

  const assessmentIds = new Set(
    activeAssessments.map((assessment) => assessment.id),
  );

  const activeAttempts = attempts.filter(
    (attempt) => assessmentIds.has(attempt.assessmentId),
  );

  const resultMap = new Map(
    results.map((result) => [result.attemptId, result]),
  );

  const submittedAttempts = activeAttempts.filter(
    (attempt) => attempt.status === "SUBMITTED",
  );

  const evaluatedResults = submittedAttempts
    .map((attempt) => resultMap.get(attempt.id))
    .filter((result) => result !== undefined);

  const passedAttempts = evaluatedResults.filter(
    (result) => result.passed,
  ).length;

  const failedAttempts = evaluatedResults.length - passedAttempts;

  const totalEvaluated = evaluatedResults.length;

  const assessmentReports = activeAssessments.map((assessment) => {
    const assessmentAttempts = activeAttempts.filter(
      (attempt) => attempt.assessmentId === assessment.id,
    );

    const assessmentResults = assessmentAttempts
      .filter((attempt) => attempt.status === "SUBMITTED")
      .map((attempt) => resultMap.get(attempt.id))
      .filter((result) => result !== undefined);

    const passed = assessmentResults.filter(
      (result) => result.passed,
    ).length;

    return {
      assessmentId: assessment.id,
      title: assessment.title,
      status: assessment.status,
      totalAttempts: assessmentAttempts.length,
      submittedAttempts: assessmentAttempts.filter(
        (attempt) => attempt.status === "SUBMITTED",
      ).length,
      passed,
      failed: assessmentResults.length - passed,
      passRate:
        assessmentResults.length > 0
          ? Number(
              ((passed / assessmentResults.length) * 100).toFixed(2),
            )
          : 0,
    };
  });

  return {
    overview: {
      totalAssessments: activeAssessments.length,
      draftAssessments: activeAssessments.filter(
        (assessment) => assessment.status === "DRAFT",
      ).length,
      publishedAssessments: activeAssessments.filter(
        (assessment) => assessment.status === "PUBLISHED",
      ).length,
      totalAttempts: activeAttempts.length,
      notStartedAttempts: activeAttempts.filter(
        (attempt) => attempt.status === "NOT_STARTED",
      ).length,
      inProgressAttempts: activeAttempts.filter(
        (attempt) => attempt.status === "IN_PROGRESS",
      ).length,
      submittedAttempts: submittedAttempts.length,
      expiredAttempts: activeAttempts.filter(
        (attempt) => attempt.status === "EXPIRED",
      ).length,
      passedAttempts,
      failedAttempts,
      passRate:
        totalEvaluated > 0
          ? Number(((passedAttempts / totalEvaluated) * 100).toFixed(2))
          : 0,
    },
    assessmentReports,
  };
};

export const AttemptServices = {
  evaluateSubmission,
  startAttempt,
  getMyAttempt,
  recordCheatingActivity,
  getMyResults,
  getCompanyAssessmentResults,
  submitAttempt,
  getCompanyCheatingActivities,
  getAdminReports,
};