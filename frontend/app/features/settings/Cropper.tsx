"use client";

import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { FieldFrame } from "../../components/FieldFrame";
import { useT } from "../../hooks/i18n";
import { useIsTouch } from "../../hooks/media";
import {
  type Crop,
  Fingers,
  MAX_ZOOM,
  middleOf,
  moveBy,
  type Point,
  zoomOf,
  zoomTo,
} from "../../lib/crop";
import { messages } from "./crop/messages";

const STEP = 0.05;
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -STEP, y: 0 },
  ArrowRight: { x: STEP, y: 0 },
  ArrowUp: { x: 0, y: -STEP },
  ArrowDown: { x: 0, y: STEP },
};
const ZOOMS: Record<string, number> = { "+": 1.1, "=": 1.1, "-": 1 / 1.1 };

interface Size {
  width: number;
  height: number;
}

const zoomBy = (crop: Crop, picture: Size, factor: number, at?: Point) =>
  zoomTo(crop, picture, zoomOf(crop, picture) * factor, at);

function pointOf(
  frame: Element,
  { clientX, clientY }: { clientX: number; clientY: number },
): Point {
  const { left, top, width, height } = frame.getBoundingClientRect();
  return { x: (clientX - left) / width, y: (clientY - top) / height };
}

/** Chooses the square of a picture that becomes my photo. The button for it is outside, and submits `form`. */
export function Cropper({
  form,
  url,
  picture,
  onUse,
}: {
  form: string;
  /** Of the file. */
  url: string;
  picture: Size;
  onUse: (crop: Crop) => void;
}) {
  const t = useT(messages);
  const isTouch = useIsTouch();
  const [crop, setCrop] = useState(() => middleOf(picture));
  const [fingers] = useState(() => new Fingers());
  const frame = useRef<HTMLDivElement>(null);
  const id = useId();

  // React listens in a way that cannot keep the dialog from scrolling.
  useEffect(() => {
    const element = frame.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const at = pointOf(element, event);
      const factor = Math.exp(-event.deltaY / 500);
      setCrop((now) => zoomBy(now, picture, factor, at));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [picture]);

  const onPointerDown = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.press(event.pointerId, pointOf(event.currentTarget, event));
  };
  const onPointerMove = (event: PointerEvent) => {
    const to = pointOf(event.currentTarget, event);
    const moved = fingers.move(event.pointerId, to);
    if (!moved) return;
    setCrop((now) =>
      zoomBy(moveBy(now, picture, moved.by), picture, moved.factor, moved.at),
    );
  };
  const onPointerUp = (event: PointerEvent) => {
    const { x, y } = pointOf(event.currentTarget, event);
    if (!fingers.release(event.pointerId)) return;
    setCrop((now) => moveBy(now, picture, { x: 0.5 - x, y: 0.5 - y }));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const by = ARROWS[event.key];
    const factor = ZOOMS[event.key];
    if (by) setCrop((now) => moveBy(now, picture, by));
    else if (factor) setCrop((now) => zoomBy(now, picture, factor));
    else return;
    event.preventDefault();
  };

  const zoom = zoomOf(crop, picture);
  const part = (pixels: number) => `${(pixels / crop.side) * 100}%`;
  return (
    <form
      id={form}
      className="stack-4"
      onSubmit={(event) => {
        event.preventDefault();
        onUse(crop);
      }}
    >
      <p id={`${id}-hint`} className="text-meta text-muted">
        {t(isTouch ? "touchHint" : "mouseHint")}
      </p>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- An application is one to the reader; the rule does not know it. */}
      <div
        ref={frame}
        role="application"
        aria-label={t("photo")}
        aria-describedby={`${id}-hint`}
        tabIndex={0}
        data-focus-first=""
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(event) => fingers.release(event.pointerId)}
        onKeyDown={onKeyDown}
        className="relative mx-auto aspect-square w-full max-w-[45dvh] cursor-grab touch-none overflow-hidden rounded bg-wash"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt=""
          draggable={false}
          className="absolute"
          style={{
            background: "#fff", // what is transparent becomes white
            width: part(picture.width),
            height: part(picture.height),
            left: part(-crop.left),
            top: part(-crop.top),
          }}
        />
      </div>
      <FieldFrame id={`${id}-zoom`} label={t("zoom")}>
        <input
          id={`${id}-zoom`}
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.1}
          value={zoom}
          aria-valuetext={`${Math.round(zoom * 100)} %`}
          onChange={(event) =>
            setCrop((now) => zoomTo(now, picture, Number(event.target.value)))
          }
          className="h-11 w-full accent-ink"
        />
      </FieldFrame>
    </form>
  );
}
