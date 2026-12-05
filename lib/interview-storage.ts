import { z } from "zod";
import { interviewAttemptSchema, interviewReportSchema, soloSessionSchema } from "@/lib/interview-bot";

export const storedInterviewSchema = z.object({
  id: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  role: z.string().min(1).max(200), level: z.string().max(100), type: z.string().max(100),
  questions: z.array(z.string().min(1).max(2000)).min(1).max(20),
  techstack: z.array(z.string().max(100)).max(30),
  createdAt: z.string(), userId: z.string(), finalized: z.boolean(),
  updatedAt: z.iso.datetime().optional(),
  company: z.string().max(100).optional(),
  companyLogo: z.string().regex(/^\/companies\/[a-z0-9-]+\.(svg|png)$/).optional(),
  difficulty: z.enum(["Easy", "Medium", "Hard"]).default("Medium"),
  lastResult: interviewReportSchema.optional(),
  attempts: z.array(interviewAttemptSchema).default([]),
  soloSessions: z.array(soloSessionSchema).default([]),
  questionSource: z.enum(["ai", "curated"]).optional(),
  jobDescription: z.string().max(6000).default(""),
});
export const librarySchema = z.array(storedInterviewSchema).max(1000);
