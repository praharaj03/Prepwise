import { z } from "zod";

export const generatedQuestionsSchema = z.object({
  questions: z.array(z.string().trim().min(10).max(2000)).min(1).max(20),
});

export function validateGeneratedQuestions(output: unknown, amount: number) {
  const { questions } = generatedQuestionsSchema.parse(output);
  const normalized = questions.map((question) => question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim());
  if (questions.length !== amount || new Set(normalized).size !== amount) {
    throw new Error("The interviewer did not return a complete set of distinct questions. Please try again.");
  }
  return questions;
}
