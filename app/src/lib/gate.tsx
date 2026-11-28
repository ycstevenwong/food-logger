import { createContext, useContext } from 'react';

/** Lets screens tell the root layout that onboarding (profile + weight) is complete. */
export const GateContext = createContext<{ markOnboarded: () => void; onboarded: boolean }>({
  markOnboarded: () => {},
  onboarded: true,
});
export const useGate = () => useContext(GateContext);
