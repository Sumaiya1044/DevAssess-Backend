import { z } from "zod";

const startAttemptSchema = z.object({
  body: z.object({
    assessmentId: z.number().int().positive(),
  }),
});

const attemptIdSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

const evaluateSubmissionSchema = z.object({
  params: z.object({
    submissionId: z.coerce.number().int().positive(),
  }),
  body: z.object({
    score: z.number().min(0),
    feedback: z.string().optional(),
  }),
});

const cheatingActivitySchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
  body: z.object({
    action: z.literal("TAB_SWITCH"),
  }),
});

export const AttemptValidations = {
  startAttemptSchema,
  attemptIdSchema,
  evaluateSubmissionSchema,
  cheatingActivitySchema,
};