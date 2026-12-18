import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";

/** Chargement simple d'une ressource GET avec annulation des réponses périmées. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const req = useRef(0);
  const load = useCallback(() => {
    if (!path) return;
    const id = ++req.current;
    setLoading(true);
    api<T>(path).then(
      (d) => {
        if (id !== req.current) return;
        setData(d);
        setError(null);
        setLoading(false);
      },
      (e: ApiError) => {
        if (id !== req.current) return;
        setError(e);
        setLoading(false);
      },
    );
  }, [path]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}
