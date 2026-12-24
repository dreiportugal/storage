import { CheckIcon } from "@/components/icons";
import { binColors, type BinColor } from "@/core/types";

/** Colour swatches as a native radio group, so arrow keys work. */
export function ColorPicker({
  name,
  value,
  onChange,
}: {
  name: string;
  value: BinColor;
  onChange: (color: BinColor) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Color</legend>
      <div className="flex flex-wrap gap-2">
        {binColors.map((color) => (
          <label
            key={color}
            data-bin={color}
            className="relative cursor-pointer"
          >
            <input
              type="radio"
              name={name}
              value={color}
              checked={value === color}
              onChange={() => onChange(color)}
              className="peer sr-only"
            />
            <span className="grid size-8 place-items-center rounded-md bg-bin text-background ring-offset-2 ring-offset-background peer-checked:ring-2 peer-checked:ring-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring [&_svg]:invisible peer-checked:[&_svg]:visible">
              <CheckIcon className="size-4" />
            </span>
            <span className="sr-only">{color}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
