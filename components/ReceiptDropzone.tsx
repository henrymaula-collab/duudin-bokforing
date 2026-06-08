"use client";

import { useRef, useState } from "react";

export default function ReceiptDropzone({
  onFile,
  loading,
}: {
  onFile: (file: File) => void;
  loading: boolean;
}) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      onClick={() => inputRef.current?.click()}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition ${
        drag ? "border-stone-900 bg-stone-50" : "border-stone-300 bg-white hover:border-stone-400"
      } ${loading ? "pointer-events-none opacity-60" : ""}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
      {loading ? (
        <div className="flex flex-col items-center gap-3 text-stone-600">
          <Spinner />
          <p className="text-sm font-medium">Claude läser kvittot och konterar…</p>
        </div>
      ) : (
        <>
          <ReceiptIcon />
          <p className="mt-3 text-sm font-medium text-stone-800">
            Släpp ett kvitto här — bild eller PDF
          </p>
          <p className="mt-1 text-xs text-stone-500">eller klicka för att välja fil</p>
        </>
      )}
    </div>
  );
}

function Spinner() {
  return (
    <svg className="h-7 w-7 animate-spin text-stone-700" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
    </svg>
  );
}

function ReceiptIcon() {
  return (
    <svg className="h-9 w-9 text-stone-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 3v18l2-1 2 1 2-1 2 1 2-1 2 1V3l-2 1-2-1-2 1-2-1-2 1-2-1Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 8h6M9 12h6M9 16h3" />
    </svg>
  );
}
