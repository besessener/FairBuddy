"use client";

import { type ReactNode, useId, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { useT } from "../../hooks/i18n";
import { messages } from "./messages";

interface Bar {
  name: string;
  /** Written out, so nobody has to read it off the length. */
  text: string;
  /** 0 to 100. */
  length: number;
}
export interface BarRow {
  key: string;
  label: string;
  /** Decoration beside it: a face or an emoji. */
  mark?: ReactNode;
  /** The entries behind it. */
  href: string;
  bars: Bar[];
}

const FILLS = [
  // Without this, paper would show no bars at all.
  "bg-ink [print-color-adjust:exact]",
  "border-2 border-l-0 border-ink",
] as const;

function Bars({ row, isSingle }: { row: BarRow; isSingle: boolean }) {
  return (
    <li>
      <AppLink
        href={row.href}
        overlay="push"
        className="flex items-center gap-3 py-2 hover:bg-wash active:bg-wash"
      >
        {row.mark}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="min-w-0 wrap-anywhere">{row.label}</span>
            {isSingle && (
              <span className="ml-auto font-medium figures">
                {row.bars[0]?.text}
              </span>
            )}
          </span>
          <span className="mt-1 block space-y-0.5">
            {row.bars.map((bar, index) => (
              <span key={bar.name} className="flex items-center gap-2">
                {/* Decoration: name and amount are text. The border shows its length without colours. */}
                <span aria-hidden="true" className="h-3 min-w-0 flex-1">
                  <span
                    style={{ width: `${bar.length}%` }}
                    className={`bar block h-full min-w-px ${FILLS[index]}`}
                  />
                </span>
                {!isSingle && (
                  <span className="min-w-20 text-right text-meta figures">
                    <span className="sr-only">{bar.name} </span>
                    {bar.text}
                  </span>
                )}
              </span>
            ))}
          </span>
        </span>
      </AppLink>
    </li>
  );
}

/** Bars in one ink with their values beside them, or the same as a table. Every bar leads to its entries. */
export function BarChart({
  title,
  summary,
  column,
  rows,
  more,
}: {
  title: string;
  summary: string;
  /** Head of the first column of the table. */
  column: string;
  rows: BarRow[];
  more?: ReactNode;
}) {
  const t = useT(messages);
  const heading = useId();
  const [isTable, setIsTable] = useState(false);
  const names = rows[0]?.bars.map(({ name }) => name) ?? [];
  const isSingle = names.length === 1;

  return (
    <figure aria-labelledby={heading} className="flex h-full flex-col">
      <figcaption>
        <h2 id={heading} className="text-head">
          {title}
        </h2>
        <p className="mt-0.5 text-meta text-muted">{summary}</p>
      </figcaption>
      {isTable ? (
        <table className="mt-3 w-full text-left">
          <thead>
            <tr className="border-b-2 border-ink text-meta text-muted">
              <th scope="col" className="py-2 font-normal">
                {column}
              </th>
              {names.map((name) => (
                <th
                  key={name}
                  scope="col"
                  className="py-2 pl-3 text-right font-normal"
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, bars }) => (
              <tr key={key} className="border-b last:border-0">
                <th scope="row" className="py-2 font-normal wrap-anywhere">
                  {label}
                </th>
                {bars.map(({ name, text }) => (
                  <td key={name} className="py-2 pl-3 text-right figures">
                    {text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          {!isSingle && (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-meta">
              {names.map((name, index) => (
                <li key={name} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`bar h-3 w-6 ${FILLS[index]}`}
                  />
                  {name}
                </li>
              ))}
            </ul>
          )}
          <ul className="mt-2">
            {rows.map((row) => (
              <Bars key={row.key} row={row} isSingle={isSingle} />
            ))}
          </ul>
        </>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 pt-2 print:hidden">
        <button
          type="button"
          onClick={() => setIsTable(!isTable)}
          className="word"
        >
          {t(isTable ? "showChart" : "showTable")}
        </button>
        {more}
      </div>
    </figure>
  );
}
