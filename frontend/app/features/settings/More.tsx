"use client";

import { About } from "./About";
import { Account } from "./Account";
import { Data } from "./Data";
import { Input } from "./Input";
import { Language } from "./Language";
import { Look } from "./Look";
import { Notifications } from "./Notifications";

/** Everything below the first screen of a phone. */
export function More() {
  return (
    <>
      <Notifications />
      <Look />
      <Language />
      <Input />
      <Data />
      <Account />
      <About />
    </>
  );
}
