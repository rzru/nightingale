import type { ReactNode } from 'react';

import { t, translateText, type TranslationKey } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { ButtonGroup } from '@/shared/components/ui/button-group';
import { FieldDescription } from '@/shared/components/ui/field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { cn } from '@/shared/utils/cn';

import { NUMBER_PICKER_SIZE } from './constants';

type SettingsSelectOption = { value: string; label: string; description?: string };

type SettingsSelectProps = {
  id?: string;
  label: string;
  placeholder: string;
  value: string;
  options: readonly SettingsSelectOption[];
  disabled?: boolean;
  triggerClassName?: string;
  onValueChange: (value: string) => void;
};

export function SettingsSelect({
  id,
  label,
  placeholder,
  value,
  options,
  disabled = false,
  triggerClassName,
  onValueChange,
}: SettingsSelectProps) {
  return (
    <Select disabled={disabled} onValueChange={onValueChange} value={value}>
      <SelectTrigger id={id} className={cn('w-full', triggerClassName)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" className="w-[var(--radix-select-trigger-width)]">
        <SelectGroup>
          <SelectLabel>{label}</SelectLabel>
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              description={
                option.description !== undefined ? translateText(option.description) : undefined
              }
            >
              {translateText(option.label)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

type SettingsButtonGroupOption<T> = {
  value: T;
  label: TranslationKey;
};

type SettingsButtonGroupProps<T> = {
  value: T;
  options: SettingsButtonGroupOption<T>[];
  segment: number;
  getFocusClassName: (segment: number, slot?: number) => string;
  onChange: (value: T) => void;
};

export function SettingsButtonGroup<T>({
  value,
  options,
  segment,
  getFocusClassName,
  onChange,
}: SettingsButtonGroupProps<T>) {
  return (
    <ButtonGroup>
      {options.map((option, index) => (
        <Button
          key={option.label}
          variant={option.value === value ? 'default' : 'outline'}
          onClick={() => onChange(option.value)}
          className={getFocusClassName(segment, index)}
        >
          {t(option.label)}
        </Button>
      ))}
    </ButtonGroup>
  );
}

type NumberButtonGroupProps = {
  name: string;
  value: number;
  segment: number;
  getFocusClassName: (segment: number, slot?: number) => string;
  onChange: (value: number) => void;
};

export function NumberButtonGroup({
  name,
  value,
  segment,
  getFocusClassName,
  onChange,
}: NumberButtonGroupProps) {
  return (
    <ButtonGroup className="scrollbar-hide w-full max-w-full items-center justify-start overflow-x-auto py-1 px-0.5">
      {Array.from({ length: NUMBER_PICKER_SIZE }, (_, index) => {
        const option = index + 1;

        return (
          <Button
            key={`${name}-${option}`}
            onClick={() => onChange(option)}
            variant={value === option ? 'default' : 'outline'}
            className={getFocusClassName(segment, index)}
          >
            {option}
          </Button>
        );
      })}
    </ButtonGroup>
  );
}

export function PageHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="space-y-1">
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <FieldDescription>{children}</FieldDescription>;
}

export function SettingsSection({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3 pt-2 first:pt-0">
      <h2 className="shrink-0 text-sm font-semibold text-muted-foreground">{title}</h2>
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
    </div>
  );
}
