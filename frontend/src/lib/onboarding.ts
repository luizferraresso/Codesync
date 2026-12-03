export const ONBOARDING_KEY = 'hospedja.onboarding.v1';
export function initialDestination(native: boolean, completed: boolean): '/app/home' | '/onboarding' {
  return native && !completed ? '/onboarding' : '/app/home';
}
