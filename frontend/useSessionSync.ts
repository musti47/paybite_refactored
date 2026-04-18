import { useEffect } from 'react';
import axios from 'axios';

export function useSessionSync(sessionId: string, setState: any) {
  useEffect(() => {
    if (!sessionId) return;
    const fetch = async () => {
      const { data } = await axios.get(`/sessions/${sessionId}`);
      setState((s: any) => ({ ...s, ...data }));
    };
    fetch();
    const int = setInterval(fetch, 10000);
    return () => clearInterval(int);
  }, [sessionId]);
}
