import { Icon } from "./Icon";

/** Why a form was refused, above its button. Always there, so that a new text is read out. */
export function FormAlert({ text }: { text: string | null }) {
  return (
    <div role="alert">
      {text && (
        <p className="flex gap-2 text-body text-destructive">
          <span className="pt-0.5">
            <Icon name="warning" />
          </span>
          {text}
        </p>
      )}
    </div>
  );
}
