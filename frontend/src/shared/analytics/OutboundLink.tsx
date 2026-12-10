"use client";

import type { ComponentProps } from "react";
import { trackOutboundClick, type OutboundClick } from "./outboundClicks";

type Props = Omit<ComponentProps<"a">, "onClick" | "onAuxClick"> & OutboundClick;

export function OutboundLink({ store, productId, page, ...props }: Props) {
  const track = () => trackOutboundClick({ store, productId, page });
  return <a {...props} onClick={track} onAuxClick={event => { if (event.button === 1) track(); }} />;
}
