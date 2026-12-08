import { ptBR } from '../../i18n/pt-BR';
import { THEMES } from '../../theme/themes';

interface ThemePickerProps {
  currentId: string;
  disabled: boolean;
  onPick: (themeId: string) => void;
}

/** One option per shipped theme; the choice is saved in the account and follows the member to any device (TEMA-01). */
export function ThemePicker({ currentId, disabled, onPick }: ThemePickerProps) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">{ptBR.settings.themeLegend}</legend>
      <div
        role="radiogroup"
        aria-label={ptBR.settings.themeLegend}
        className="flex flex-wrap gap-3"
      >
        {THEMES.map((theme) => (
          <label key={theme.meta.id} className="relative">
            <input
              type="radio"
              name="theme"
              checked={theme.meta.id === currentId}
              disabled={disabled}
              onChange={() => onPick(theme.meta.id)}
              className="peer sr-only"
            />
            <span className="border-theme bg-bg peer-checked:bg-accent peer-checked:text-on-accent flex min-h-11 items-center rounded-full px-5 font-bold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-disabled:opacity-60">
              {theme.meta.name}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
