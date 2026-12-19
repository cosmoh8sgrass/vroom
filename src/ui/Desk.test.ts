import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Desk } from "./Desk";

const desk = (props: Partial<ComponentProps<typeof Desk>>) =>
  renderToStaticMarkup(
    createElement(Desk, {
      mic: null, micState: "off", talking: false, hint: null, text: "", setText: () => undefined, onMic: () => undefined, onSend: () => true,
      firstTime: true, betTime: false, alone: true, ...props,
    }),
  );

const BET = /is going to win this/;

describe("Desk ideas", () => {
  it("keeps the winner call back until it has a chance of landing", () => {
    for (const firstTime of [true, false]) expect(desk({ firstTime, betTime: false })).not.toMatch(BET);
    expect(desk({ firstTime: true, betTime: false })).toContain("Try one:");
  });

  it("offers the winner call first, labelled, once the race is far enough in", () => {
    for (const firstTime of [true, false]) {
      const html = desk({ firstTime, betTime: true });
      expect(html).not.toContain("Try one:");
      expect(html.match(/Call the winner:<\/span><button[^>]*>([^<]*)<\/button>/)?.[1]).toMatch(BET);
    }
  });
});
