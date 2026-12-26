/** After a refused form: the first field with an error gets the focus, once it is marked. */
export function focusInvalid(form: HTMLElement): void {
  requestAnimationFrame(() =>
    form.querySelector<HTMLElement>("[aria-invalid]")?.focus(),
  );
}
