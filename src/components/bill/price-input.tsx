"use client";

import { useState } from "react";
import { Input, type InputProps } from "@/components/ui/input";
import { senInput } from "@/lib/formatters/currency";
import { readSen } from "@/lib/ocr/normalize";
import { MAX_ROUNDING_ABS, MAX_RUPIAH_FIELD } from "@/lib/validators/limits";

type Props = Omit<InputProps, "value" | "onChange"> & {
  sen: number;
  signed?: boolean;
  onAmount: (value: number) => void;
};

/** Biarkan koma dan nol terakhir tetap ada selama pengguna mengetik. */
export function PriceInput({ sen, signed, onAmount, ...props }: Props) {
  const [text, setText] = useState<string | null>(null);
  return <Input {...props} inputMode={signed ? "text" : "decimal"}
    className={["invalid:border-[var(--owe)]", props.className].join(" ")}
    value={text ?? (sen ? senInput(sen) : "")}
    onChange={event => {
      const input = event.currentTarget;
      const raw = input.value.trim();
      const amount = raw === "" ? 0 : readSen(raw);
      const valid = amount !== undefined && (signed ? Math.abs(amount) <= MAX_ROUNDING_ABS * 100
        : amount >= 0 && amount <= MAX_RUPIAH_FIELD * 100);
      input.setCustomValidity(valid ? "" : "Cek nominal, gunakan maksimal dua angka desimal.");
      setText(input.value);
      if (valid) onAmount(amount);
    }}
    onBlur={event => {
      if (event.currentTarget.validity.valid) setText(null);
    }} />;
}
