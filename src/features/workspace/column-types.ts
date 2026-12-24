import type { ComponentType } from "react";

import {
  ButtonTypeIcon,
  CheckboxTypeIcon,
  CurrencyTypeIcon,
  DateTypeIcon,
  FileTypeIcon,
  FormulaTypeIcon,
  LinkTypeIcon,
  NoteTypeIcon,
  NumberTypeIcon,
  SelectTypeIcon,
  TextTypeIcon,
  UrlTypeIcon,
} from "@/components/icons";
import type { ColumnType } from "@/core/types";

export const columnTypeInfo: Record<
  ColumnType,
  { label: string; hint: string; Icon: ComponentType<{ className?: string }> }
> = {
  text: { label: "Text", hint: "Names, codes", Icon: TextTypeIcon },
  note: { label: "Note", hint: "Longer writing", Icon: NoteTypeIcon },
  number: { label: "Number", hint: "Counts, sizes", Icon: NumberTypeIcon },
  currency: { label: "Money", hint: "Costs, totals", Icon: CurrencyTypeIcon },
  date: { label: "Date", hint: "Due dates", Icon: DateTypeIcon },
  select: { label: "Choice", hint: "Status, category", Icon: SelectTypeIcon },
  checkbox: { label: "Checkbox", hint: "Yes or no", Icon: CheckboxTypeIcon },
  file: { label: "Files", hint: "Photos, documents", Icon: FileTypeIcon },
  link: {
    label: "Row in a table",
    hint: "Links two tables",
    Icon: LinkTypeIcon,
  },
  formula: {
    label: "Formula",
    hint: "Worked out for you",
    Icon: FormulaTypeIcon,
  },
  button: {
    label: "Button",
    hint: "Changes in one press",
    Icon: ButtonTypeIcon,
  },
  url: { label: "Web link", hint: "Any website", Icon: UrlTypeIcon },
};
