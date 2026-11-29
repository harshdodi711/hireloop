import type { RubricCriterion } from "@/lib/api/types";

export function validateRubric(criteria: RubricCriterion[]): string | null {
  if (criteria.length === 0) return "Keep at least one criterion.";
  if (criteria.some((c) => c.name.trim().length < 2)) return "Every criterion needs a name.";
  if (criteria.some((c) => !c.description.trim())) return "Every criterion needs a short description.";
  if (criteria.some((c) => !(c.weight >= 0 && c.weight <= 10))) return "Weights must be between 0 and 10.";
  if (criteria.every((c) => c.weight === 0)) return "At least one criterion needs a weight above 0.";
  return null;
}
