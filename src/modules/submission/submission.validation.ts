import { z } from "zod";

const JsonValue = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.any()),
  z.record(z.string(), z.any()),
]);

const createSubmissionSchema = z.object({
  body: z.object({
    attemptId: z.number().int().positive(),
    assessmentQuestionId: z.number().int().positive(),
    answer: JsonValue.optional(),
    code: z.string().max(50000).optional(),
    language: z.string().max(50).optional(),
  }).refine(
    (data) => data.answer !== undefined || data.code !== undefined,
    { message: "Either answer or code is required" },
  ),
});

const runCodeSchema = z.object({
  body: z.object({
    attemptId: z.number().int().positive(),
    assessmentQuestionId: z.number().int().positive(),
    code: z.string().min(1).max(50000),
    input: z.string().max(10000).optional(),
    language: z.enum(["python", "javascript", "cpp"]),
  }),
});

const submissionIdSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

export const SubmissionValidations = {
  createSubmissionSchema,
  runCodeSchema,
  submissionIdSchema,
};
