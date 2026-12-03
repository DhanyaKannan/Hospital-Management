import { useCallback, useEffect, useRef, useState } from 'react';
import { extractApiError } from '../api/axios';

export const useFetch = (fetcher, deps = [], options = {}) => {
  const { enabled = true, initialData = null } = options;
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(Boolean(enabled));
  const [error, setError] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const execute = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return null;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetcher();
      if (mountedRef.current) {
        setData(response.data);
      }
      return response.data;
    } catch (err) {
      const parsed = extractApiError(err);
      if (mountedRef.current) {
        setError(parsed.message);
      }
      return null;
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);

  useEffect(() => {
    execute();
  }, [execute]);

  return { data, loading, error, refetch: execute, setData };
};
