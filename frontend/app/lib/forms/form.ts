type Errors<V> = Partial<Record<keyof V, string>>;

export interface FormState<V> {
  values: V;
  errors: Errors<V>;
  status: "idle" | "sending" | "failed";
}
export interface Form<V> {
  get(): FormState<V>;
  subscribe(listener: () => void): () => void;
  set<K extends keyof V>(field: K, value: V[K]): void;
  /** Checks the field once something was typed; walking past an empty one is no mistake. */
  blur(field: keyof V): void;
  /** Validates, reports the first bad field through `onInvalid`, else submits. */
  submit(): Promise<void>;
}

/**
 * Errors appear on blur and on submit, and disappear while typing as soon as they are solved.
 * When `submit` rejects, the status becomes "failed"; showing the reason is up to the caller.
 */
export function createForm<V>(options: {
  initial: V;
  validate: (values: V) => Errors<V>;
  submit: (values: V) => Promise<void>;
  onInvalid: (field: keyof V) => void;
}): Form<V> {
  const { initial, validate } = options;
  const fields = Object.keys(initial as object) as (keyof V)[];
  const listeners = new Set<() => void>();
  let state: FormState<V> = { values: initial, errors: {}, status: "idle" };

  const update = (change: Partial<FormState<V>>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };
  const errorsWith = (values: V, shown: (keyof V)[]): Errors<V> => {
    const found = validate(values);
    return Object.fromEntries(
      shown
        .filter((field) => found[field])
        .map((field) => [field, found[field]]),
    ) as Errors<V>;
  };
  const shownFields = () => fields.filter((field) => state.errors[field]);

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(field, value) {
      const values = { ...state.values, [field]: value };
      update({
        values,
        errors: errorsWith(values, shownFields()),
        status: state.status === "failed" ? "idle" : state.status,
      });
    },
    blur(field) {
      if (state.values[field] === initial[field]) return;
      update({ errors: errorsWith(state.values, [...shownFields(), field]) });
    },
    async submit() {
      if (state.status === "sending") return;
      const errors = errorsWith(state.values, fields);
      const invalid = fields.find((field) => errors[field]);
      if (invalid !== undefined) {
        update({ errors });
        options.onInvalid(invalid);
        return;
      }
      update({ errors, status: "sending" });
      try {
        await options.submit(state.values);
        update({ status: "idle" });
      } catch {
        update({ status: "failed" });
      }
    },
  };
}
