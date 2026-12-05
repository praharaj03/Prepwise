import type { Metadata } from "next";
import InterviewFeedback from "@/components/InterviewFeedback";

export const metadata: Metadata = { title: "Interview feedback" };
export default async function FeedbackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InterviewFeedback id={id} />;
}
