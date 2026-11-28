import { useCallback, useRef, useState } from 'react';
import { mealTypeFor } from '../core/mealType';
import type { MealItem } from '../core/types';
import * as api from '../lib/api';
import { ApiError } from '../lib/api';
import { prepareJpeg } from '../lib/image';

export type LogState = 'idle' | 'uploading' | 'estimating' | 'ready' | 'error';
type Step = 'prepare' | 'create' | 'upload' | 'estimate' | 'save';

interface Job {
  kind: 'photo' | 'text';
  uri?: string;
  text?: string; // trimmed
  hint?: string;
  jpeg?: Uint8Array;
  mealId?: string;
  items?: MealItem[];
}

function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  return new ApiError(e instanceof Error ? e.message : 'Something went wrong', 0, 'unknown');
}

export function useLogMeal() {
  const [state, setState] = useState<LogState>('idle');
  const [mealId, setMealId] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const job = useRef<Job | null>(null);
  const failed = useRef<Step | null>(null);
  const busy = useRef(false);

  // Runs steps from `from` onward; each completed step stores its result on the job
  // so a later resume never repeats it.
  const run = useCallback(async (from: Step) => {
    const j = job.current;
    if (!j || busy.current) return;
    busy.current = true;
    setError(null);
    const photo = j.kind === 'photo';
    const order: Step[] = photo ? ['prepare', 'create', 'upload', 'estimate', 'save'] : ['create', 'estimate', 'save'];
    let step: Step = from;
    try {
      for (const s of order.slice(order.indexOf(from))) {
        step = s;
        if (s === 'prepare') {
          setState('uploading');
          j.jpeg = await prepareJpeg(j.uri as string);
        } else if (s === 'create') {
          setState(photo ? 'uploading' : 'estimating');
          const now = new Date();
          const draft = await api.createDraftMeal({
            eatenAt: now,
            mealType: mealTypeFor(now),
            hint: j.hint,
            inputText: photo ? undefined : j.text,
          });
          j.mealId = draft.id;
          setMealId(draft.id);
        } else if (s === 'upload') {
          setState('uploading');
          await api.uploadMealPhoto(j.mealId as string, j.jpeg as Uint8Array);
        } else if (s === 'estimate') {
          setState('estimating');
          const body = photo
            ? { mealId: j.mealId as string }
            : { text: j.hint ? `${j.text}\n${j.hint}` : (j.text as string) };
          j.items = await api.requestEstimate(body);
        } else {
          setState('estimating');
          await api.saveDraftItems(j.mealId as string, j.items as MealItem[]);
        }
      }
      failed.current = null;
      setState('ready');
    } catch (e) {
      failed.current = step;
      setError(toApiError(e));
      setState('error');
    } finally {
      busy.current = false;
    }
  }, []);

  const startPhoto = useCallback(async (uri: string, hint?: string) => {
    if (busy.current) return;
    setMealId(null);
    job.current = { kind: 'photo', uri, hint: hint?.trim() || undefined };
    await run('prepare');
  }, [run]);

  const startText = useCallback(async (text: string, hint?: string) => {
    if (busy.current) return;
    setMealId(null);
    const trimmed = text.trim();
    if (!trimmed) {
      job.current = null;
      failed.current = null;
      setError(new ApiError('Describe what you ate first.', 0, 'empty_text'));
      setState('error');
      return;
    }
    job.current = { kind: 'text', text: trimmed, hint: hint?.trim() || undefined };
    await run('create');
  }, [run]);

  const canRetry = state === 'error' && failed.current !== null && error?.code !== 'daily_cap';

  const retry = useCallback(async () => {
    if (!failed.current || error?.code === 'daily_cap') return;
    await run(failed.current);
  }, [run, error]);

  return { state, mealId, error, canRetry, startPhoto, startText, retry };
}
