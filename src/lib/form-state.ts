import { z } from 'zod';
export type ActionState = {
  error?: string;
  success?: string;
  nextActions?: { label: string; href: string }[];
  fieldErrors?: Record<string, string[]>;
};
export function validationState(error: z.ZodError): ActionState {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string') (fieldErrors[field] ??= []).push(issue.message);
  }
  return { error: 'Please check the highlighted fields.', fieldErrors };
}
