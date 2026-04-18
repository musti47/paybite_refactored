import React, { createContext, useState, FC, PropsWithChildren } from 'react';
import { useSessionSync } from './useSessionSync';

export interface SessionState {
  tableId?: string;
  sessionId?: string;
  status?: 'OPEN' | 'PAYING' | 'CLOSED';
  remainingAmount?: number;
  paymentEnabled?: boolean;
}

export const SessionContext = createContext<{
  state: SessionState;
  setState: React.Dispatch<React.SetStateAction<SessionState>>;
} | null>(null);

export const SessionProvider: FC<PropsWithChildren> = ({ children }) => {
  const [state, setState] = useState<SessionState>(() => {
    try {
      return JSON.parse(localStorage.getItem('session') || '{}');
    } catch { return {}; }
  });

  useSessionSync(state.sessionId as string, setState);

  return (
    <SessionContext.Provider value={{ state, setState }}>
      {children}
    </SessionContext.Provider>
  );
};
