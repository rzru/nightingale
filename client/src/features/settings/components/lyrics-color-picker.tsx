import { ChevronDownIcon, RotateCcwIcon } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

import {
  clamp,
  hsvToRgb,
  normalizeRgba,
  rgbToHsv,
  rgbaCss,
  rgbaString,
  sameRgba,
  type Hsv,
  type RgbaColor,
} from '@/features/playback/lib/lyrics-colors';
import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import { cn } from '@/shared/utils/cn';

const CHECKERBOARD_IMAGE =
  'linear-gradient(45deg, #d4d4d8 25%, transparent 25%), linear-gradient(-45deg, #d4d4d8 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #d4d4d8 75%), linear-gradient(-45deg, transparent 75%, #d4d4d8 75%)';

const CHECKERBOARD_STYLE: CSSProperties = {
  backgroundColor: '#fff',
  backgroundImage: CHECKERBOARD_IMAGE,
  backgroundSize: '8px 8px',
  backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
};

const HUE_TRACK_STYLE: CSSProperties = {
  backgroundImage:
    'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
};

function ColorSwatch({ color, className }: { color: RgbaColor; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex shrink-0 overflow-hidden rounded-[4px] border border-foreground/15',
        className,
      )}
      style={CHECKERBOARD_STYLE}
    >
      <span className="absolute inset-0" style={{ backgroundColor: rgbaCss(color) }} />
    </span>
  );
}

type ColorSliderProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  trackStyle: CSSProperties;
  trackContent?: ReactNode;
  valueText?: string;
  onChange: (value: number) => void;
  onCommit: () => void;
};

function ColorSlider({
  label,
  value,
  min,
  max,
  step,
  trackStyle,
  trackContent,
  valueText,
  onChange,
  onCommit,
}: ColorSliderProps) {
  const ratio = max === min ? 0 : clamp((value - min) / (max - min), 0, 1);

  return (
    <label className="relative flex h-5 w-full touch-none items-center rounded-full outline-none focus-within:ring-2 focus-within:ring-ring/60">
      <div
        className="relative h-3 w-full overflow-hidden rounded-full border border-border/50"
        style={trackStyle}
      >
        {trackContent}
      </div>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-white shadow-md ring-1 ring-black/20"
        style={{ left: `${ratio * 100}%` }}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={valueText}
        className="color-slider-input absolute inset-0 h-full w-full cursor-pointer opacity-0"
        onChange={(event) => onChange(Number(event.currentTarget.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        onBlur={onCommit}
      />
    </label>
  );
}

type ChannelInputProps = {
  label: string;
  value: number;
  max: number;
  onValueChange: (value: number) => void;
};

function ChannelInput({ label, value, max, onValueChange }: ChannelInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[10px] leading-none text-muted-foreground">{label}</span>
      <Input
        inputMode="numeric"
        value={draft ?? String(value)}
        aria-label={label}
        className="h-7 px-1.5 text-center font-mono text-[11px] tabular-nums"
        onFocus={(event) => {
          setDraft(String(value));
          event.currentTarget.select();
        }}
        onBlur={() => setDraft(null)}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setDraft(next);
          const parsed = Number(next);
          if (next !== '' && Number.isFinite(parsed)) {
            onValueChange(clamp(Math.round(parsed), 0, max));
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur();
          } else if (event.key === 'Escape') {
            setDraft(null);
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

type LyricsColorPickerProps = {
  id?: string;
  label: string;
  value: RgbaColor;
  defaultValue: RgbaColor;
  triggerClassName?: string;
  onChange: (color: RgbaColor) => void;
  onCommit: (color: RgbaColor) => void;
};

export function LyricsColorPicker({
  id,
  label,
  value,
  defaultValue,
  triggerClassName,
  onChange,
  onCommit,
}: LyricsColorPickerProps) {
  const normalizedValue = normalizeRgba(value);
  const normalizedDefault = normalizeRgba(defaultValue);
  const valueRef = useRef(normalizedValue);
  const hsvRef = useRef(rgbToHsv(normalizedValue));
  const lastEmittedRef = useRef<RgbaColor | null>(null);
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(normalizedValue));
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const next = normalizeRgba(value);
    if (lastEmittedRef.current !== null && sameRgba(next, lastEmittedRef.current)) {
      return;
    }
    valueRef.current = next;
    const nextHsv = rgbToHsv(next);
    hsvRef.current = nextHsv;
    setHsv(nextHsv);
  }, [value, valueRef]);

  const emitColor = (color: RgbaColor, commit: boolean) => {
    const next = normalizeRgba(color);
    valueRef.current = next;
    const nextHsv = rgbToHsv(next);
    hsvRef.current = nextHsv;
    setHsv(nextHsv);
    lastEmittedRef.current = next;
    onChange(next);
    if (commit) {
      onCommit(next);
    }
  };

  const emitHsv = (nextHsv: Hsv, alpha: number, commit: boolean) => {
    hsvRef.current = nextHsv;
    setHsv(nextHsv);
    const next = normalizeRgba({ ...hsvToRgb(nextHsv), a: alpha });
    valueRef.current = next;
    lastEmittedRef.current = next;
    onChange(next);
    if (commit) {
      onCommit(next);
    }
  };

  const emitAlpha = (alpha: number, commit: boolean) => {
    const next = normalizeRgba({ ...valueRef.current, a: alpha });
    valueRef.current = next;
    lastEmittedRef.current = next;
    onChange(next);
    if (commit) {
      onCommit(next);
    }
  };

  const commitLatest = () => {
    onCommit(valueRef.current);
  };

  const handleSvPointer = (event: ReactPointerEvent<HTMLButtonElement>, commit: boolean) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const s = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const v = clamp(1 - (event.clientY - rect.top) / rect.height, 0, 1);
    emitHsv({ h: hsvRef.current.h, s, v }, valueRef.current.a, commit);
  };

  const handleSvPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    handleSvPointer(event, false);
  };

  const handleSvPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }
    handleSvPointer(event, false);
  };

  const handleSvPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }
    handleSvPointer(event, false);
    event.currentTarget.releasePointerCapture(event.pointerId);
    commitLatest();
  };

  const handleSvKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? 0.1 : 0.02;
    let next = hsvRef.current;

    switch (event.key) {
      case 'ArrowLeft':
        next = { ...next, s: clamp(next.s - step, 0, 1) };
        break;
      case 'ArrowRight':
        next = { ...next, s: clamp(next.s + step, 0, 1) };
        break;
      case 'ArrowUp':
        next = { ...next, v: clamp(next.v + step, 0, 1) };
        break;
      case 'ArrowDown':
        next = { ...next, v: clamp(next.v - step, 0, 1) };
        break;
      default:
        return;
    }

    event.preventDefault();
    emitHsv(next, valueRef.current.a, true);
  };

  const alphaTrackContent = (
    <div
      className="absolute inset-0"
      style={{
        backgroundImage: `linear-gradient(to right, rgba(${normalizedValue.r}, ${normalizedValue.g}, ${normalizedValue.b}, 0), rgba(${normalizedValue.r}, ${normalizedValue.g}, ${normalizedValue.b}, 1))`,
      }}
    />
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          className={cn(
            'flex h-7 w-full items-center justify-between gap-1.5 rounded-md border border-input bg-input/20 px-2 py-1.5 text-xs/relaxed font-normal whitespace-nowrap transition-colors outline-none hover:border-ring hover:bg-input/50 hover:ring-0 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30 dark:hover:bg-input/50',
            triggerClassName,
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <ColorSwatch color={normalizedValue} className="size-4" />
            <span className="truncate font-mono text-[11px] tabular-nums">
              {rgbaString(normalizedValue)}
            </span>
          </span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[22rem] max-w-[calc(100vw-2rem)] gap-3 p-3"
        aria-label={label}
      >
        <button
          type="button"
          aria-label={t('settings.lyricsColors.saturationBrightness')}
          className="relative h-36 w-full cursor-crosshair touch-none overflow-hidden rounded-lg border border-border/70 outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          style={{
            backgroundColor: `hsl(${hsv.h} 100% 50%)`,
            backgroundImage:
              'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
          }}
          onPointerDown={handleSvPointerDown}
          onPointerMove={handleSvPointerMove}
          onPointerUp={handleSvPointerUp}
          onPointerCancel={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
          onKeyDown={handleSvKeyDown}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md ring-1 ring-black/25"
            style={{
              left: `${hsv.s * 100}%`,
              top: `${(1 - hsv.v) * 100}%`,
              backgroundColor: rgbaCss({ ...normalizedValue, a: 1 }),
            }}
          />
        </button>

        <div className="flex flex-col gap-2">
          <ColorSlider
            label={t('settings.lyricsColors.hue')}
            value={Math.round(hsv.h)}
            min={0}
            max={360}
            step={1}
            trackStyle={HUE_TRACK_STYLE}
            valueText={`${Math.round(hsv.h)}°`}
            onChange={(next) => {
              emitHsv({ ...hsvRef.current, h: next }, valueRef.current.a, false);
            }}
            onCommit={commitLatest}
          />
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <ColorSlider
                label={t('settings.lyricsColors.alpha')}
                value={Math.round(normalizedValue.a * 100)}
                min={0}
                max={100}
                step={1}
                trackStyle={CHECKERBOARD_STYLE}
                trackContent={alphaTrackContent}
                valueText={`${Math.round(normalizedValue.a * 100)}%`}
                onChange={(next) => emitAlpha(next / 100, false)}
                onCommit={commitLatest}
              />
            </div>
            <span className="w-8 text-right font-mono text-[10px] tabular-nums text-muted-foreground">
              {Math.round(normalizedValue.a * 100)}%
            </span>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          <ChannelInput
            label={t('settings.lyricsColors.red')}
            value={normalizedValue.r}
            max={255}
            onValueChange={(r) => emitColor({ ...valueRef.current, r }, true)}
          />
          <ChannelInput
            label={t('settings.lyricsColors.green')}
            value={normalizedValue.g}
            max={255}
            onValueChange={(g) => emitColor({ ...valueRef.current, g }, true)}
          />
          <ChannelInput
            label={t('settings.lyricsColors.blue')}
            value={normalizedValue.b}
            max={255}
            onValueChange={(b) => emitColor({ ...valueRef.current, b }, true)}
          />
          <ChannelInput
            label={t('settings.lyricsColors.alpha')}
            value={Math.round(normalizedValue.a * 100)}
            max={100}
            onValueChange={(percent) => emitAlpha(percent / 100, true)}
          />
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
          <span className="min-w-0 truncate font-mono text-[11px] tabular-nums text-muted-foreground">
            {rgbaString(normalizedValue)}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 shrink-0 gap-1 px-1.5 text-[11px] text-foreground/80 hover:bg-muted hover:text-foreground"
            onClick={() => emitColor(normalizedDefault, true)}
          >
            <RotateCcwIcon className="size-3" />
            {t('settings.lyricsColors.resetToDefault')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
