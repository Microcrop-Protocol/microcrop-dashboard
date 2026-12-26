import * as React from "react";
import { format, isValid } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { DateRange } from "react-day-picker";

const safeFormat = (d: Date | undefined, fmt: string): string => {
  if (!d || !(d instanceof Date) || !isValid(d)) return "";
  try {
    return format(d, fmt);
  } catch {
    return "";
  }
};

import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface DateRangePickerProps {
  value?: DateRange;
  onChange?: (range: DateRange | undefined) => void;
  className?: string;
  presets?: boolean;
}

const presetRanges = [
  { label: "Today", days: 0 },
  { label: "Last 7 days", days: 7 },
  { label: "Last 30 days", days: 30 },
  { label: "Last 90 days", days: 90 },
  { label: "Last year", days: 365 },
] as const;

export function DateRangePicker({ 
  value, 
  onChange, 
  className,
  presets = true 
}: DateRangePickerProps) {
  const isMobile = useIsMobile();
  const [selectedPreset, setSelectedPreset] = React.useState<string>("30");

  const handlePresetChange = (days: string) => {
    setSelectedPreset(days);
    const daysNum = parseInt(days);
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - daysNum);
    onChange?.({ from, to });
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {presets && (
        <Select value={selectedPreset} onValueChange={handlePresetChange}>
          <SelectTrigger className="w-[140px]" aria-label="Select date range preset">
            <SelectValue placeholder="Select range" />
          </SelectTrigger>
          <SelectContent>
            {presetRanges.map((preset) => (
              <SelectItem key={preset.days} value={preset.days.toString()}>
                {preset.label}
              </SelectItem>
            ))}
            <SelectItem value="custom">Custom</SelectItem>
          </SelectContent>
        </Select>
      )}
      
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className={cn(
              "justify-start text-left font-normal",
              !value && "text-muted-foreground"
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {value?.from && isValid(value.from) ? (
                value.to && isValid(value.to) ? (
                  <>
                    {safeFormat(value.from, "LLL dd, y")} -{" "}
                    {safeFormat(value.to, "LLL dd, y")}
                  </>
                ) : (
                  safeFormat(value.from, "LLL dd, y")
                )
              ) : (
                "Pick a date range"
              )}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            initialFocus
            mode="range"
            defaultMonth={value?.from}
            selected={value}
            onSelect={onChange}
            numberOfMonths={isMobile ? 1 : 2}
            className="pointer-events-auto"
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
