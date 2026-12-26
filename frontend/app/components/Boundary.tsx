"use client";

import { Component, type ReactNode } from "react";

import { Crash } from "./Crash";

/**
 * Around a part of a screen, so that its crash leaves the rest alone. Give it a `key` that changes
 * with what it shows. `catchError` of Next does the same for 2.5 kB more on every page.
 */
export class Boundary extends Component<
  { children: ReactNode },
  { crash: { error: unknown } | null }
> {
  state = { crash: null as { error: unknown } | null };

  static getDerivedStateFromError(error: unknown) {
    return { crash: { error } };
  }

  render() {
    const { crash } = this.state;
    return crash ? <Crash error={crash.error} /> : this.props.children;
  }
}
