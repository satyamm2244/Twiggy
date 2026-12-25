import { ValidationError, type DishVegType, type UserDiet } from '@twiggy-genie/shared';

export interface GuardrailDishInput {
  id: string;
  name: string;
  vegType: DishVegType;
  jainFriendly: boolean;
  allergens: string[] | null | undefined;
}

export interface GuardrailUserProfile {
  diet: UserDiet;
  allergens: string[];
}

export function normalizeAllergenToken(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function stripSimplePlural(token: string): string {
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

export function allergensMatch(userAllergen: string, dishAllergen: string): boolean {
  const normalizedUser = normalizeAllergenToken(userAllergen);
  const normalizedDish = normalizeAllergenToken(dishAllergen);

  if (!normalizedUser || !normalizedDish) {
    return false;
  }

  return (
    normalizedUser === normalizedDish ||
    stripSimplePlural(normalizedUser) === stripSimplePlural(normalizedDish)
  );
}

export function assertDietCompatibility(dish: GuardrailDishInput, diet: UserDiet): void {
  switch (diet) {
    case 'veg':
      if (dish.vegType !== 'veg') {
        throw new ValidationError(
          `Dish "${dish.name}" is not compatible with your veg diet preference.`,
          [{ path: 'guardrail', message: 'diet_restriction_veg' }],
        );
      }
      return;

    case 'jain':
      if (!dish.jainFriendly || dish.vegType !== 'veg') {
        throw new ValidationError(
          `Dish "${dish.name}" is not marked jain-friendly and cannot be added for a jain diet.`,
          [{ path: 'guardrail', message: 'diet_restriction_jain' }],
        );
      }
      return;

    case 'eggetarian':
      if (dish.vegType === 'nonveg') {
        throw new ValidationError(
          `Dish "${dish.name}" is non-vegetarian and is not allowed for an eggetarian diet.`,
          [{ path: 'guardrail', message: 'diet_restriction_eggetarian' }],
        );
      }
      return;

    case 'nonveg':
      return;
  }
}

export function assertAllergenSafety(dish: GuardrailDishInput, userAllergens: string[]): void {
  if (!Array.isArray(dish.allergens)) {
    throw new ValidationError(
      `Dish "${dish.name}" cannot be added because its allergen information is missing or unknown.`,
      [{ path: 'guardrail', message: 'unknown_allergen_data' }],
    );
  }

  const conflictingAllergens: string[] = [];

  for (const userAllergen of userAllergens) {
    const matched = dish.allergens.some((dishAllergen) =>
      allergensMatch(userAllergen, dishAllergen),
    );
    if (matched) {
      const normalized = normalizeAllergenToken(userAllergen);
      if (normalized && !conflictingAllergens.includes(normalized)) {
        conflictingAllergens.push(normalized);
      }
    }
  }

  if (conflictingAllergens.length > 0) {
    throw new ValidationError(
      `Dish "${dish.name}" contains restricted allergen(s) from your profile: ${conflictingAllergens.join(', ')}.`,
      [{ path: 'guardrail', message: 'allergen_restriction_violation' }],
    );
  }
}

export function assertDishAllowedForUser(
  dish: GuardrailDishInput,
  userProfile: GuardrailUserProfile,
): void {
  assertDietCompatibility(dish, userProfile.diet);
  assertAllergenSafety(dish, userProfile.allergens);
}
