import { z } from "zod";

export const deliveryFeedbackSchema = z.object({
  assessable: z.boolean(),
  score: z.number().int().min(0).max(100).nullable(),
  summary: z.string().trim().min(1).max(600),
  observations: z.array(z.string().trim().min(1).max(300)).max(3),
  improvements: z.array(z.string().trim().min(1).max(300)).max(3),
});
export type DeliveryFeedback = z.infer<typeof deliveryFeedbackSchema>;
export const deliveryRequestSchema = z.object({
  snapshots: z.array(z.string().max(250_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/)).min(1).max(3),
});

export function summarizeDelivery(feedback: DeliveryFeedback[]): DeliveryFeedback | undefined {
  const assessed = feedback.filter((item) => item.assessable && item.score !== null);
  if (!assessed.length) return undefined;
  return {
    assessable: true,
    score: Math.round(assessed.reduce((sum, item) => sum + item.score!, 0) / assessed.length),
    summary: assessed.at(-1)!.summary,
    observations: [...new Set(assessed.flatMap((item) => item.observations))].slice(-3),
    improvements: [...new Set(assessed.flatMap((item) => item.improvements))].slice(-3),
  };
}
