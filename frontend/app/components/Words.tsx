/** For prerendered pages: holds both languages, CSS shows the one of `<html lang>`. */
export function Words({ en, de }: { en: string; de: string }) {
  return (
    <>
      <span data-words="en" lang="en">
        {en}
      </span>
      <span data-words="de" lang="de">
        {de}
      </span>
    </>
  );
}
