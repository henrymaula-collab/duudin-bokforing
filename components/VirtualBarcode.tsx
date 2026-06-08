"use client";

// Finnish virtuaaliviivakoodi rendered as a Code-128 (subset C) barcode.
// The 54-digit `code` is the contract (see lib/bankbar.ts); JsBarcode adds the
// Mod-103 check + Start/Stop itself, so we pass the raw digits only.
// Renders an inline <svg> (vector → prints crisp inside #invoice).

import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";

export default function VirtualBarcode({ code }: { code: string }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current || !code) return;
    JsBarcode(svgRef.current, code, {
      format: "CODE128C",
      displayValue: false,
      margin: 0,
      height: 46,
      width: 1,
    });
  }, [code]);

  if (!code) return null;

  return <svg ref={svgRef} className="h-[46px] w-full" aria-label={code} />;
}
