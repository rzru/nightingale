import { useState } from 'react';

import { Checkbox } from '@/shared/components/ui/checkbox';
import { Field, FieldGroup } from '@/shared/components/ui/field';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import type { PluginSettingSchema } from '@/types/PluginSettingSchema';

type NumberInputProps = {
  id: string;
  value: unknown;
  fallback: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
};

function NumberInput({ id, value, fallback, min, max, disabled, onChange }: NumberInputProps) {
  const resolved = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const [text, setText] = useState(String(resolved));

  return (
    <Input
      id={id}
      type="number"
      min={min}
      max={max}
      value={text}
      disabled={disabled}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        const parsed = Number(next);
        if (next.trim() !== '' && Number.isFinite(parsed)) {
          onChange(parsed);
        }
      }}
      onBlur={() => setText(String(resolved))}
    />
  );
}

const stringValue = (value: unknown, setting: PluginSettingSchema): string => {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof setting.default === 'string') {
    return setting.default;
  }
  if (setting.type === 'select') {
    return setting.options?.[0] ?? '';
  }
  return '';
};

const numberFallback = (setting: PluginSettingSchema): number => {
  if (typeof setting.default === 'number') {
    return setting.default;
  }
  return setting.min ?? 0;
};

const booleanValue = (value: unknown, setting: PluginSettingSchema): boolean => {
  if (typeof value === 'boolean') {
    return value;
  }
  return typeof setting.default === 'boolean' ? setting.default : false;
};

type PluginSettingsFormProps = {
  schema: readonly PluginSettingSchema[];
  values: Record<string, unknown>;
  disabled?: boolean;
  onChange: (key: string, value: unknown) => void;
};

export const PluginSettingsForm = ({
  schema,
  values,
  disabled,
  onChange,
}: PluginSettingsFormProps) => (
  <FieldGroup>
    {schema.map((setting) => {
      const id = `plugin-setting-${setting.key}`;
      const value = values[setting.key];

      if (setting.type === 'boolean') {
        return (
          <Field key={setting.key}>
            <div className="flex items-center gap-2">
              <Checkbox
                id={id}
                checked={booleanValue(value, setting)}
                disabled={disabled}
                onCheckedChange={(checked) => onChange(setting.key, checked === true)}
              />
              <Label htmlFor={id}>{setting.label}</Label>
            </div>
          </Field>
        );
      }

      if (setting.type === 'number') {
        return (
          <Field key={setting.key}>
            <Label htmlFor={id}>{setting.label}</Label>
            <NumberInput
              id={id}
              value={value}
              fallback={numberFallback(setting)}
              min={setting.min}
              max={setting.max}
              disabled={disabled}
              onChange={(next) => onChange(setting.key, next)}
            />
          </Field>
        );
      }

      if (setting.type === 'select') {
        return (
          <Field key={setting.key}>
            <Label htmlFor={id}>{setting.label}</Label>
            <Select
              value={stringValue(value, setting)}
              disabled={disabled}
              onValueChange={(next) => onChange(setting.key, next)}
            >
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" className="w-[var(--radix-select-trigger-width)]">
                {(setting.options ?? []).map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        );
      }

      return (
        <Field key={setting.key}>
          <Label htmlFor={id}>{setting.label}</Label>
          <Input
            id={id}
            type={setting.type === 'secret' ? 'password' : 'text'}
            autoComplete={setting.type === 'secret' ? 'off' : undefined}
            value={stringValue(value, setting)}
            disabled={disabled}
            onChange={(event) => onChange(setting.key, event.target.value)}
          />
        </Field>
      );
    })}
  </FieldGroup>
);
