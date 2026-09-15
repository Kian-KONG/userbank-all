/** Map RTK Query results onto the previous TanStack Query field names. */

export function wrapQuery<T extends {
  isLoading: boolean;
  isUninitialized: boolean;
}>(result: T) {
  return {
    ...result,
    isPending: result.isLoading || result.isUninitialized,
  };
}

export function wrapMutation<Arg, Result>(
  trigger: (arg: Arg) => { unwrap: () => Promise<Result> },
  result: {
    error?: unknown;
    isLoading: boolean;
    isError: boolean;
    data?: Result;
    reset: () => void;
  },
) {
  return {
    mutate: (arg: Arg) => {
      void trigger(arg);
    },
    mutateAsync: (arg: Arg) => trigger(arg).unwrap(),
    isPending: result.isLoading,
    isError: result.isError,
    error: result.error,
    data: result.data,
    reset: result.reset,
  };
}
