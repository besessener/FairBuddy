import type { ReactNode } from "react";

import { Avatar } from "../components/Avatar";
import { CategoryIcon } from "../components/CategoryIcon";
import { Icon } from "../components/Icon";
import type { Category, Color } from "../lib/client";
import { pieces } from "./messages";
import { bilingual } from "./words";

const say = bilingual(pieces);

function Piece({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="md:row-span-2 md:grid md:grid-rows-subgrid">
      <h2 className="mb-3 self-end text-row md:mb-0">{title}</h2>
      <div className="self-start divide-y rounded-card bg-card px-4 card-lift">
        {children}
      </div>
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
    <div className="flex min-h-16 flex-wrap items-center gap-x-3 py-2">
      {mark}
      <div className="min-w-0 flex-[1_1_6rem]">
        <p className="text-body font-semibold">{title}</p>
        {detail && <p className="text-small text-muted-foreground">{detail}</p>}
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
        <p className="text-row tabular-nums">
          {say((_, money) => money(amount))}
        </p>
        <p
          className={`text-small ${isMine ? "text-positive" : "text-muted-foreground"}`}
        >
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
        <span aria-hidden="true" className="flex items-center gap-1">
          <Avatar name={name} emoji={emoji} color={color} size={28} />
          <Icon name="arrow" size={16} />
          <Avatar name="Ada" emoji="🦊" color="marigold" size={28} />
        </span>
      }
      title={say((t) => t(text))}
    >
      <span className="ml-auto text-row tabular-nums">
        {say((_, money) => money(amount))}
      </span>
    </Row>
  );
}

function Mark({ icon }: { icon: "transfer" | "qr" }) {
  return (
    <span className="grid size-10 flex-none place-items-center rounded-control bg-muted">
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
