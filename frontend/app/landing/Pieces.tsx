import type { ReactNode } from "react";

import { FaceRow } from "../components/Avatar";
import { CategoryIcon } from "../components/CategoryIcon";
import { Icon } from "../components/Icon";
import type { Category, Color } from "../lib/client";
import { pieces } from "./messages";
import { bilingual } from "./words";

const say = bilingual(pieces);

function Piece({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="md:row-span-2 md:grid md:grid-rows-subgrid">
      <h2 className="mb-2 self-end text-head md:mb-0">{title}</h2>
      <div className="self-start divide-y">{children}</div>
    </section>
  );
}

function Row({
  mark,
  title,
  detail,
  children,
}: {
  mark: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-15 flex-wrap items-center gap-x-3 py-2">
      {mark}
      <div className="min-w-0 flex-[1_1_6rem]">
        <p className="font-medium">{title}</p>
        {detail && <p className="text-meta text-muted">{detail}</p>}
      </div>
      {children}
    </div>
  );
}

function Expense({
  category,
  title,
  payer,
  amount,
  effect,
}: {
  category: Category;
  title: "dinner" | "taxi";
  payer: "youPaid" | "miaPaid";
  amount: number;
  effect: number;
}) {
  const isMine = effect > 0;
  return (
    <Row
      mark={<CategoryIcon category={category} kind="expense" />}
      title={say((t) => t(title))}
      detail={say((t) => t(payer))}
    >
      <div className="ml-auto text-right">
        <p className="font-medium tabular-nums">
          {say((_, money) => money(amount))}
        </p>
        <p className={`text-meta ${isMine ? "text-plus" : "text-muted"}`}>
          {say((t, money) =>
            t(isMine ? "lent" : "share", {
              amount: money(Math.abs(effect)),
            }),
          )}
        </p>
      </div>
    </Row>
  );
}

function Payment({
  name,
  emoji,
  color,
  text,
  amount,
}: {
  name: string;
  emoji: string;
  color: Color;
  text: "benPays" | "miaPays";
  amount: number;
}) {
  return (
    <Row
      mark={
        <FaceRow
          members={[
            { id: "1", name, emoji, color },
            { id: "2", name: "Ada", emoji: "🦊", color: "sky" },
          ]}
        />
      }
      title={say((t) => t(text))}
    >
      <span className="ml-auto font-medium tabular-nums">
        {say((_, money) => money(amount))}
      </span>
    </Row>
  );
}

function Mark({ icon }: { icon: "transfer" | "qr" }) {
  return (
    <span className="grid size-7 flex-none place-items-center">
      <Icon name={icon} />
    </span>
  );
}

/** The three promises as rows of the app. The payments settle exactly these two expenses, by 3. */
export function Pieces() {
  return (
    <div className="grid gap-8 md:grid-cols-3 md:gap-x-6 md:gap-y-3">
      <Piece title={say((t) => t("addTitle"))}>
        <Expense
          category="food"
          title="dinner"
          payer="youPaid"
          amount={9000}
          effect={6000}
        />
        <Expense
          category="transport"
          title="taxi"
          payer="miaPaid"
          amount={2400}
          effect={-800}
        />
      </Piece>
      <Piece title={say((t) => t("settleTitle"))}>
        <Payment
          name="Ben"
          emoji="🐻"
          color="sky"
          text="benPays"
          amount={3800}
        />
        <Payment
          name="Mia"
          emoji="🐸"
          color="rose"
          text="miaPays"
          amount={1400}
        />
      </Piece>
      <Piece title={say((t) => t("payTitle"))}>
        <Row
          mark={<Mark icon="transfer" />}
          title={say((t) => t("paypal"))}
          detail={say((t) => t("paypalHow"))}
        />
        <Row
          mark={<Mark icon="qr" />}
          title={say((t) => t("bank"))}
          detail={say((t) => t("bankHow"))}
        />
      </Piece>
    </div>
  );
}
