import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface Option {
  value: string;
  label: string;
}

interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: Option[];
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

const TRIGGER =
  "inline-flex h-7 w-full items-center gap-2 rounded-md border border-line-strong bg-transparent px-3 text-left text-[13px] text-foreground outline-none transition-colors hover:bg-fill focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-40";

/** A drop-down list: an outlined field, and a panel with a hairline. The chosen entry carries
 * a check at its end and no colour. */
export function Select({ value, onValueChange, options, ariaLabel, disabled = false, className }: SelectProps) {
  const chosen = options.find((option) => option.value === value);
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectPrimitive.Trigger asChild>
        <button type="button" aria-label={ariaLabel} className={cn(TRIGGER, className)}>
          <span className="flex-1 truncate">{chosen?.label ?? value}</span>
          <SelectPrimitive.Icon asChild>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </SelectPrimitive.Icon>
        </button>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-line-strong bg-surface-high p-1 animate-fade-in"
        >
          <SelectPrimitive.Viewport>
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                className="flex h-8 items-center gap-2 rounded-sm px-2.5 text-[13px] outline-none select-none data-[highlighted]:bg-fill data-[disabled]:opacity-40"
              >
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className="ml-auto">
                  <Check className="size-4" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
