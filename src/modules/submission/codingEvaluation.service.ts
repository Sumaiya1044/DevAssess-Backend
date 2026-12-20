import AppError from "../../utils/AppError.js";
import { Judge0Services } from "./judge0.service.js";

interface TestCase {
  input: string;
  expectedOutput: string;
}

const normalizeOutput = (value: string) =>
  value.replace(/\r\n/g, "\n").trim();

const evaluateCodingSubmission = async (
  code: string | null,
  language: string | null,
  testCases: unknown,
  marks: number,
) => {
  if (!code || !language) {
    throw new AppError(400, "Coding submission is missing code or language");
  }

  if (!Array.isArray(testCases) || testCases.length === 0) {
    throw new AppError(400, "No test cases configured for this coding question");
  }

  const cases = testCases as TestCase[];

  let passedCases = 0;
  const totalCases = cases.length;

  for (const testCase of cases) {
    if (
      typeof testCase.input !== "string" ||
      typeof testCase.expectedOutput !== "string"
    ) {
      throw new AppError(400, "Invalid coding test case configuration");
    }

    const result = await Judge0Services.executeCode({
      code,
      language,
      input: testCase.input,
    });

    if (
      result.status === "Accepted" &&
      result.stdout !== null &&
      normalizeOutput(result.stdout) ===
        normalizeOutput(testCase.expectedOutput)
    ) {
      passedCases++;
    }
  }

  const score = Number(
    ((passedCases / totalCases) * marks).toFixed(2),
  );

  return {
    score,
    feedback: `${passedCases}/${totalCases} test cases passed`,
    passedCases,
    totalCases,
  };
};

export const CodingEvaluationServices = {
  evaluateCodingSubmission,
};
