import { MEMBER_COLORS } from '../../../shared/member-colors';
import { ptBR } from '../../i18n/pt-BR';
import { MEMBER_COLOR_CLASSES } from './member-color-classes';

interface ColorPickerProps {
  current: string;
  /** Colors other members of the household already use: they cannot be taken (TEMA-03). */
  takenByOthers: readonly string[];
  disabled: boolean;
  onPick: (color: string) => void;
}

/** The 8 identification colors as a radio group; a color another member has is shown but cannot be picked (AUTH-04, TEMA-03). */
export function ColorPicker({ current, takenByOthers, disabled, onPick }: ColorPickerProps) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">{ptBR.settings.colorLegend}</legend>
      <div
        role="radiogroup"
        aria-label={ptBR.settings.colorLegend}
        className="flex flex-wrap gap-3"
      >
        {MEMBER_COLORS.map((color) => (
          <label key={color} className="relative">
            <input
              type="radio"
              name="member-color"
              checked={color === current}
              disabled={disabled || takenByOthers.includes(color)}
              onChange={() => onPick(color)}
              className="peer sr-only"
            />
            <span className="sr-only">{ptBR.memberColors[color]}</span>
            <span
              aria-hidden="true"
              className={`${MEMBER_COLOR_CLASSES[color]} border-theme block size-11 rounded-full peer-checked:ring-4 peer-checked:ring-offset-2 peer-checked:ring-current peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-disabled:opacity-30`}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
