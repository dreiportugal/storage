import type { ComponentType } from "react";

import {
  BoardViewIcon,
  CalendarViewIcon,
  CardsViewIcon,
  GridViewIcon,
} from "@/components/icons";
import type { ColumnType, ViewType } from "@/core/types";

export const viewTypeInfo: Record<
  ViewType,
  {
    label: string;
    hint: string;
    Icon: ComponentType<{ className?: string }>;
    /** A layout that places rows by a column needs one of this type. */
    needs?: ColumnType;
  }
> = {
  grid: { label: "Grid", hint: "Rows and columns", Icon: GridViewIcon },
  cards: { label: "Cards", hint: "Good for photos", Icon: CardsViewIcon },
  board: {
    label: "Board",
    hint: "Grouped by a choice",
    Icon: BoardViewIcon,
    needs: "select",
  },
  calendar: {
    label: "Calendar",
    hint: "Placed by a date",
    Icon: CalendarViewIcon,
    needs: "date",
  },
};
